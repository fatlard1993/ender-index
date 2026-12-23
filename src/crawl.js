import { mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { readContent, readIcon, readLinks, readMods } from 'ender-launcher/metadata';
import { HOSTS as HOST_TITLES } from 'ender-launcher/rank';
import { listEntries } from 'ender-launcher/archive';
import { scanJar } from 'ender-launcher/scan';

import * as codeberg from './codeberg';
import { fetchSteady, RateLimited } from './fetch';
import * as github from './github';
import * as gitlab from './gitlab';
import * as modrinthApi from './modrinth';
import { ASSETS, detailsQuery, repoOf } from './graphqlRepos';
import { OPTED_OUT, optedOutOn, optsOut } from './optOut';
import { COUNTS_EVERY, readChecks, writeChecks } from './checks';
import { CHANGES, SEEN, changesOf, fingerprint, readSeen, seenText, track } from './changes';
import { writeReleases } from './releases';
import { pruneWords, readDocs, writeWords } from './docs';
import { manifest } from './manifest';
import { buildProviders, providersText } from './providers';
import { readWithheld, withheldReason } from './withheld';
import { UNSOURCED_KEPT, reachingUnsourced, releaseOf, unsourcedClasses } from './sourced';
import { HISTORY, PAGE, PAGES, holdCounts, issuesOf, updateRecord, vanish } from './record';
import {
	GIST_LINE,
	MODRINTH_LINE,
	MODRINTH_PACKS,
	buildPacks,
	crawlModrinthPack,
	crawlPack,
	packDemand,
	packPage,
} from './packs';
import { buildSearch, latestAssets, themesOf, withPackCounts } from './search';
import { contributorsOf } from './contributors';
import {
	DONATIONS,
	FUNDING_PATHS,
	fundingLinksOf,
	linksOf,
	parseFunding,
	readmeSupport,
	supportLinks,
} from './funding';
import { rawUrl } from './raw';
import { readmeSummary } from './summary';

export const DATA = join(import.meta.dir, '..', 'data');

/** Icons are kept by the hash of their bytes, so a mod whose icon never changes stores it once. */
export const ICONS = join(DATA, 'icons');

/** Larger than any mod jar has reason to be; past it, the asset is recorded as refused rather than fetched. */
export const MAX_DOWNLOAD = 256 * 1024 * 1024;

export const readJson = async (path, fallback) => {
	const file = Bun.file(path);

	return (await file.exists()) ? file.json() : fallback;
};

let writes = 0;

/**
 * A file written whole or not at all: through a file of its own beside it, renamed into place. A repository still
 * being crawled when the crawl ends is stopped wherever it is, and a record cut off mid-write would not parse.
 */
export const writeJson = async (path, value) => {
	await mkdir(dirname(path), { recursive: true });

	const temporary = `${path}.${process.pid}.${(writes += 1)}.tmp`;

	await Bun.write(temporary, `${JSON.stringify(value, undefined, '\t')}\n`);
	await rename(temporary, path);
};

/**
 * A list as JSON with each item on a line of its own: near the size of JSON with no spacing, which every page that
 * searches downloads, while a crawl's commit still shows which items changed.
 */
export const writeJsonLines = async (path, items) => {
	await mkdir(dirname(path), { recursive: true });
	await Bun.write(path, `[\n${items.map(item => JSON.stringify(item)).join(',\n')}\n]\n`);
};

export const readLines = async file =>
	(
		await Bun.file(join(DATA, file))
			.text()
			.catch(() => '')
	)
		.split('\n')
		.map(line => line.trim())
		.filter(line => line !== '' && !line.startsWith('#'));

/** The repositories found on their own hosts: by code search, by topic, or listed by hand. */
export const readRepos = () => readLines('repos.txt');

/** The repositories with no record found with no jar in their newest releases, each by the day it was looked at. */
export const NO_JARS = 'modrinth-no-jars.json';

/** How long a repository found with no jar is left before it is looked at again: an author can start attaching them. */
export const RECHECK_DAYS = 30;

const DAY = 24 * 60 * 60 * 1000;

/** Whether a repository found with no jar on this day is still left alone. */
export const restingOn = (checked, now = Date.now()) =>
	checked !== undefined && now - Date.parse(checked) < RECHECK_DAYS * DAY;

export const readNoJars = () => readJson(join(DATA, NO_JARS), {});

/** The repositories found opting out of the index, each by the day it was last seen doing so. */
export const readOptedOut = () => readJson(join(DATA, OPTED_OUT), {});

/**
 * The repositories known only from a Modrinth project's source link, crawled after every one found on its host. Those
 * the triage found no jar in lately are left out, unless `resting` asks for them too.
 */
export const readModrinthRepos = async ({ resting = false } = {}) => {
	const lines = await readLines('modrinth-repos.txt');

	if (resting) return lines;

	const noJars = await readNoJars();

	return lines.filter(line => !restingOn(noJars[line]));
};

/** Hosts name a repository whatever its case, so lines differing only in case are one repository. */
export const repositoryKey = line => line.toLowerCase();

/** Each repository once, by the first of its lines. */
export const uniqueRepositories = lines => {
	const seen = new Set();

	return [...lines].filter(line => !seen.has(repositoryKey(line)) && seen.add(repositoryKey(line)));
};

/**
 * The order a crawl takes repositories in: what packs use and was never read, then those with a release the index
 * has not read, then every one found on its own host before any known only from Modrinth, and within each, the least
 * recently fetched first, so a crawl cut short resumes where it stopped.
 */
export const crawlOrder = (found, fromModrinth, ageOf, demand = new Map(), changed = new Set()) => {
	const own = uniqueRepositories(found);
	const ownKeys = new Set(own.map(repositoryKey));
	const oldestFirst = lines => [...lines].sort((a, b) => ageOf(a) - ageOf(b));
	const listed = [
		...oldestFirst(own),
		...oldestFirst(uniqueRepositories(fromModrinth).filter(line => !ownKeys.has(repositoryKey(line)))),
	];
	const wanted = listed.filter(line => demand.has(line) && !ageOf(line)).sort((a, b) => demand.get(b) - demand.get(a));
	const updated = listed.filter(line => changed.has(line) && !wanted.includes(line));
	const first = new Set([...wanted, ...updated]);

	return [...wanted, ...updated, ...listed.filter(line => !first.has(line))];
};

export const HOSTS = { github, codeberg, gitlab };

/** Where each host's records live. A dotted directory cannot collide with a GitHub owner, whose names have no dots. */
const DIRECTORIES = { github: '', codeberg: 'codeberg.org', gitlab: 'gitlab.com' };

/** A line of repos.txt: `owner/repo` on GitHub, or `codeberg:owner/repo`, `gitlab:group/project`. */
export const parseLine = line => {
	const separator = line.indexOf(':');
	const host = separator === -1 ? 'github' : line.slice(0, separator);

	if (HOSTS[host] === undefined) throw new Error(`Unknown host "${host}" in "${line}"`);

	return { host, name: separator === -1 ? line : line.slice(separator + 1) };
};

/** The repos.txt line of a repository on its host. */
export const lineFor = ({ host, name }) => (host === 'github' ? name : `${host}:${name}`);

/** Where the crawl keeps each line it found renamed, to the line its host now names it by. */
export const RENAMES = 'renames.json';

export const readRenames = () => readJson(join(DATA, RENAMES), {});

/** A line as its host now names it, following renames one after another. */
export const renamedLine = (renames, line) => {
	const seen = new Set([line]);
	let current = line;

	while (renames[current] !== undefined && !seen.has(renames[current])) {
		current = renames[current];
		seen.add(current);
	}

	return current;
};

/** Lines as their hosts now name them, each repository once: a line followed to its record's name is not read twice. */
export const currentLines = (lines, renames) => uniqueRepositories(lines.map(line => renamedLine(renames, line)));

export const recordPath = ({ host, name }) => join(DATA, 'mods', DIRECTORIES[host], `${name}.json`);

/**
 * Stream a download to disk, hashing it on the way. Hosts do not all declare a size (GitLab release
 * links carry none), so the limit is enforced on the bytes as they arrive.
 */
export const download = async (url, path, { limit = MAX_DOWNLOAD } = {}) => {
	const response = await fetchSteady(url);

	if (!response.ok) throw new Error(`download answered ${response.status}`);

	const declared = Number(response.headers.get('content-length'));

	if (declared > limit) {
		await response.body?.cancel();

		throw new Error(`${declared} bytes is past the ${limit} byte limit`);
	}

	const hasher = new Bun.CryptoHasher('sha256');
	const writer = Bun.file(path).writer();
	let written = 0;

	try {
		for await (const chunk of response.body) {
			written += chunk.byteLength;

			if (written > limit) throw new Error(`past the ${limit} byte limit`);

			hasher.update(chunk);
			writer.write(chunk);
		}
	} finally {
		await writer.end();
	}

	return hasher.digest('hex');
};

/** Twice the largest a page draws an icon. A jar's 1024 pixel icon would otherwise cost the repository a hundred small ones. */
export const ICON_SIZE = 128;

/** An icon larger than a page draws, scaled to fit; one that fits keeps its own bytes, so pixel art stays exact. */
export const shrinkIcon = async icon => {
	const { width, height } = await new Bun.Image(icon.bytes).metadata();
	const scale = ICON_SIZE / Math.max(width, height);

	if (scale >= 1) return icon;

	const resized = new Bun.Image(icon.bytes).resize(
		Math.max(1, Math.round(width * scale)),
		Math.max(1, Math.round(height * scale)),
	);

	return { type: 'webp', bytes: Buffer.from(await resized.webp().bytes()) };
};

/** The jar's icon kept among the others, named for the page to fetch; null when it declares none a page can show. */
export const keepIcon = async (jar, icons = ICONS) => {
	let icon;

	try {
		const declared = await readIcon(jar);

		// An icon the image reader cannot open would show as a broken picture
		icon = declared && (await shrinkIcon(declared));
	} catch {
		return null;
	}

	if (icon === undefined) return null;

	const name = `${new Bun.CryptoHasher('sha256').update(icon.bytes).digest('hex')}.${icon.type}`;
	const file = Bun.file(join(icons, name));

	if (!(await file.exists())) {
		await mkdir(icons, { recursive: true });
		await Bun.write(file, icon.bytes);
	}

	return name;
};

/** The links a jar's mods give that ask for support; none when its metadata cannot be read for them. */
const jarFunding = async jar => supportLinks(await readLinks(jar).catch(() => []));

/** What a jar adds, or null when its files cannot be read for it, so it is not asked again. */
const jarContent = async jar => readContent(jar).catch(() => null);

/** Download one asset, hash it on the way in, read its mods and icon and scan it. */
/**
 * The classes of a GitHub release jar its repository at that tag has no source for, beside classes it does, that reach
 * what a payload must; or none when the repository says nothing either way. Each release's files are asked for once a
 * crawl, however many jars it carries; one GitHub will not answer now is left without a verdict rather than holding
 * the jar up.
 */
const unsourcedIn = async (path, url, trees, scan) => {
	const release = releaseOf(url);

	if (!release) return undefined;

	const key = `${release.repo}@${release.tag}`;

	if (!trees.has(key))
		trees.set(
			key,
			github.filesAt(release.repo, release.tag).catch(() => undefined),
		);

	const files = await trees.get(key);

	if (!files) return undefined;

	const classes = reachingUnsourced(unsourcedClasses(await listEntries(path), files), scan);

	return classes.length > 0 ? { count: classes.length, classes: classes.slice(0, UNSOURCED_KEPT) } : undefined;
};

const inspector =
	(scratch, knownBad, trees = new Map()) =>
	async asset => {
		if (asset.size > MAX_DOWNLOAD) throw new Error(`${asset.size} bytes is past the ${MAX_DOWNLOAD} byte limit`);

		const path = join(scratch, `${asset.id}.jar`);

		try {
			const sha256 = await download(asset.browser_download_url, path);
			let mods;
			let metadataError;

			try {
				mods = await readMods(path);
			} catch (error) {
				metadataError = error.message;
			}

			const icon = await keepIcon(path);
			const funding = await jarFunding(path);
			const content = await jarContent(path);

			try {
				const scan = await scanJar(path);
				const unsourced = await unsourcedIn(path, asset.browser_download_url, trees, scan).catch(() => undefined);

				return {
					sha256,
					mods,
					metadataError,
					icon,
					funding,
					content,
					scan,
					...(unsourced ? { unsourced } : {}),
					knownBad: knownBad.get(sha256),
				};
			} catch (error) {
				return { sha256, error: error.message, knownBad: knownBad.get(sha256) };
			}
		} finally {
			await rm(path, { force: true });
		}
	};

/**
 * Jars of the release a repository is listed by that were read before icons were, given theirs. Only that release's
 * are fetched again: the page shows one icon per mod, and every jar a crawl inspects from now on is read for one.
 */
export const fillIcons = async (record, scratch, icons = ICONS) => {
	const assets = latestAssets(record);
	let filled = 0;

	if (assets.some(asset => asset.icon)) return filled;

	for (const asset of assets) {
		if (asset.icon !== undefined) continue;

		const path = join(scratch, `icon-${asset.sha256}.jar`);

		try {
			const sha256 = await download(asset.url, path);

			// Bytes other than those scanned are not this asset's; the next crawl reads them as a swap.
			if (sha256 !== asset.sha256) continue;

			asset.icon = await keepIcon(path, icons);
			++filled;

			if (asset.icon) break;
		} catch (error) {
			console.error(`icon    ${record.repo} ${asset.name} :: ${error.message}`);
		} finally {
			await rm(path, { force: true });
		}
	}

	return filled;
};

/**
 * Jars of the release a repository is listed by that were read before all a jar says for itself was: its support
 * links, what it adds, and what its mods suggest, break and conflict with. Each is fetched again once, as for icons,
 * and given what it lacks; one without content was read before relations were too, so its mods are read again.
 */
/** Whether a jar was read before the ranges its breaks and conflicts hold for were kept. */
export const lacksRanges = asset =>
	(asset.mods ?? []).some(mod => (mod.breaks && !mod.breaksVersions) || (mod.conflicts && !mod.conflictsVersions));

export const fillJars = async (record, scratch) => {
	for (const asset of latestAssets(record)) {
		if (asset.funding !== undefined && asset.content !== undefined && !lacksRanges(asset)) continue;

		const path = join(scratch, `again-${asset.sha256}.jar`);

		try {
			// Bytes other than those scanned are not this asset's; the next crawl reads them as a swap.
			if ((await download(asset.url, path)) !== asset.sha256) continue;

			asset.funding ??= await jarFunding(path);

			const unread = asset.content === undefined;

			if (unread) asset.content = await jarContent(path);
			if (unread || lacksRanges(asset)) asset.mods = await readMods(path).catch(() => asset.mods);
		} catch (error) {
			console.error(`again   ${record.repo} ${asset.name} :: ${error.message}`);
		} finally {
			await rm(path, { force: true });
		}
	}
};

/** Remove the icons no record names, left by a mod that changed its icon or left the index. */
export const pruneIcons = async (records, icons = ICONS) => {
	const named = new Set(
		records.flatMap(record => record.releases.flatMap(release => release.assets.map(asset => asset.icon))),
	);
	const files = await readdir(icons).catch(() => []);

	await Promise.all(files.filter(file => !named.has(file)).map(file => rm(join(icons, file))));
};

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

/** Releases from 1.7.10 on: older ones are rarely modded, and their short ids are mostly mod versions. */
const releasedGameVersions = async () => {
	try {
		const response = await fetchSteady(MANIFEST);

		if (!response.ok) throw new Error(`answered ${response.status}`);

		const releases = (await response.json()).versions
			.filter(version => version.type === 'release')
			.map(version => version.id);

		return new Set(releases.slice(0, releases.indexOf('1.7.10') + 1));
	} catch (error) {
		console.error(`The game version list could not be read (${error.message}); only the newest releases are watched`);

		return new Set();
	}
};

/**
 * Where a repository's readme is: GitLab says it with the project each crawl, the others are asked once and it is
 * kept. A failure leaves it unknown, to be asked again next crawl, rather than failing the repository.
 */
const readmeOf = async ({ host, name, repo, recorded }) => {
	if (repo.readme !== undefined) return repo.readme;
	if (recorded?.readme !== undefined) return recorded.readme;

	try {
		return await HOSTS[host].readme(name);
	} catch (error) {
		if (error instanceof RateLimited) throw error;

		console.error(`readme  ${name} :: ${error.message}`);

		return undefined;
	}
};

/** A repository's readme as text, fetched once however often it is asked for; empty when it has none or fails to load. */
const readmeText = (host, name, readme) => {
	let text;

	return () =>
		(text ??= readme
			? fetchSteady(rawUrl(host, name, readme), { headers: HOSTS[host].requestHeaders?.() })
					.then(response => (response.ok ? response.text() : ''))
					.catch(() => '')
			: Promise.resolve(''));
};

/**
 * For a repository that describes itself nowhere, its readme's first paragraph, read once and kept. A readme that does
 * not load leaves it unknown, to be read next crawl.
 */
const readmeSummaryOf = async ({ host, name, repo, recorded, readme }) => {
	if (repo.description || !readme) return undefined;
	if (recorded?.readmeSummary !== undefined) return recorded.readmeSummary;

	try {
		const response = await fetchSteady(rawUrl(host, name, readme), { headers: HOSTS[host].requestHeaders?.() });

		if (response.ok) return readmeSummary(await response.text());

		console.error(`summary ${name} :: its readme answered ${response.status}`);
	} catch (error) {
		console.error(`summary ${name} :: ${error.message}`);
	}

	return undefined;
};

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The first of these files that loads, parsed, or [] when none is there; undefined when a host failed to answer. */
const fundingFrom = async (host, name, paths) => {
	for (const path of paths) {
		const response = await fetchSteady(rawUrl(host, name, path), { headers: HOSTS[host].requestHeaders?.() });

		if (response.ok) return parseFunding(await response.text());

		await response.body?.cancel();

		if (response.status !== 404) throw new Error(`${path} answered ${response.status}`);
	}

	return [];
};

/**
 * How a GitHub account takes support across its repositories: the FUNDING.yml in its repository named `.github`, which
 * GitHub shows for every repository of theirs without one, or the files of its other repositories, forks left out.
 */
const ownerFunding = async (owner, ownerRepositories) => {
	const shared = await fundingFrom('github', `${owner}/.github`, ['FUNDING.yml', '.github/FUNDING.yml']);

	if (shared.length > 0) return shared;

	return fundingLinksOf(await ownerRepositories(owner)).map(link => ({ ...link, from: 'owner-repositories' }));
};

/** Its author's own links in a readme: the owner's, or those of a contributor who made at least half its commits. */
export const authorsInReadme = (links, owner, contributors) => {
	const authors = [
		owner,
		...(contributors?.people ?? [])
			.filter(person => person.commits * 2 >= contributors.commits)
			.map(person => person.login),
	];
	const seen = new Set();

	return authors
		.flatMap(login => linksOf(links, login))
		.filter(({ url }) => !seen.has(url) && seen.add(url))
		.map(link => ({ ...link, from: 'readme' }));
};

/**
 * How a repository's author takes support: its FUNDING.yml, then its readme's links to its author's own pages, then
 * what its owner gives across their repositories, read once a crawl in `owners`. Read again weekly; an answer that
 * fails keeps what was known.
 */
export const fundingOf = async ({
	host,
	name,
	recorded,
	now,
	owners,
	readme = async () => '',
	contributors,
	ownerRepositories = github.ownerRepositoryFunding,
}) => {
	const known = { funding: recorded?.funding, fundingChecked: recorded?.fundingChecked };

	if (known.fundingChecked && Date.parse(now) - Date.parse(known.fundingChecked) < WEEK) return known;

	try {
		const owner = name.split('/')[0];
		let funding = await fundingFrom(host, name, FUNDING_PATHS);

		if (funding.length === 0) funding = authorsInReadme(readmeSupport(await readme()), owner, contributors);
		if (funding.length === 0 && host === 'github') {
			if (!owners.has(owner)) owners.set(owner, ownerFunding(owner, ownerRepositories));
			funding = await owners.get(owner);
		}

		return { funding, fundingChecked: now };
	} catch (error) {
		console.error(`funding ${name} :: ${error.message}`);

		return known;
	}
};

const PICTURE = /\.(png|jpe?g|gif|webp)$/i;

/** Where a repository keeps what is not a picture of its mod: the game's textures in its sources, and its builds. */
const NOT_PICTURES = /(^|\/)(src|build|run|gradle|\.gradle|node_modules|libs?|textures?|lang)\//i;

/** A file named as a project's mark rather than a picture of it. */
const MARK = /(^|\/)(icon|logo|badge|banner)[^/]*$/i;

export const PICTURES_KEPT = 40;

/** Of a repository's files, the pictures of its mod: an image outside its sources and builds, and not its mark. */
export const pictureFiles = paths =>
	paths.filter(path => PICTURE.test(path) && !NOT_PICTURES.test(path) && !MARK.test(path)).slice(0, PICTURES_KEPT);

/**
 * Every file of a repository, when it is a week since they were looked at: GitHub lists them in one request, which
 * tells its pictures and its documents both; on another host, none are looked for.
 */
export const filesOf = async ({ host, name, checked, now }) => {
	if (host !== 'github') return undefined;
	if (checked && Date.parse(now) - Date.parse(checked) < WEEK) return undefined;

	try {
		return await github.filesOf(name);
	} catch (error) {
		if (error instanceof RateLimited) throw error;

		console.error(`files   ${name} :: ${error.message}`);

		return undefined;
	}
};

/**
 * A repository's documents as its record keeps them, read from the files just listed: with nothing pushed since they
 * were last looked at, those recorded stand. The words of those the site writes pages of are kept beside the record.
 */
export const docsKept = async ({ files, record, recorded, checked, readme, markdown }, { data = DATA, read } = {}) => {
	const known = { docs: recorded?.docs, docsMore: recorded?.docsMore };

	if (!files) return known;
	if (known.docs && record.license === recorded.license && Date.parse(record.pushed) < Date.parse(checked))
		return known;

	try {
		const { words, ...found } = await readDocs(
			{
				host: record.host,
				repo: record.repo,
				license: record.license,
				readme,
				markdown: await markdown(),
				names: [
					record.repo.split('/').at(-1),
					...latestAssets(record).flatMap(asset => (asset.mods ?? []).map(mod => mod.name).filter(Boolean)),
				],
			},
			files,
			read,
		);

		await writeWords(data, relative(DATA, recordPath({ host: record.host, name: record.repo })), words);

		return found;
	} catch (error) {
		if (error instanceof RateLimited) throw error;

		console.error(`docs    ${record.repo} :: ${error.message}`);

		return known;
	}
};

/** A repository answering this is not there to crawl: deleted (404), or blocked by its host for legal reasons (451). */
export const repositoryGone = status => status === 404 || status === 451;

const crawlOne = async (
	line,
	{ now, inspect, gameVersions, scratch, owners, people, renames, optedOut, rescan, checks = new Map() },
) => {
	const { host, name } = parseLine(line);
	const path = recordPath({ host, name });
	const record = await readJson(path);
	let repo;

	try {
		repo = await HOSTS[host].repository(name);
	} catch (error) {
		if (!repositoryGone(error.status)) throw error;

		const result = vanish({ record, name, now });

		if (result.events.length > 0) await writeJson(path, result.record);

		return result.events;
	}

	if (optsOut(repo)) {
		await rm(path, { force: true });
		await rm(recordPath({ host, name: repo.full_name ?? name }), { force: true });
		optedOut.set(line, now.slice(0, 10));

		return [{ type: 'left', repo: repo.full_name ?? name }];
	}

	optedOut.delete(line);

	// A renamed repository answers under its new name; its record is kept under that one, where search
	// and the launcher look for it.
	const canonical = recordPath({ host, name: repo.full_name ?? name });
	const recorded = canonical === path ? record : ((await readJson(canonical)) ?? record);
	const listed = [...(await HOSTS[host].releases(name))];

	if (recorded?.history !== HISTORY) {
		for (let page = 2, last = listed; last.length === PAGE && page <= PAGES; ++page) {
			last = await HOSTS[host].releases(name, page);
			listed.push(...last);
		}
	}

	const result = await updateRecord({
		record: recorded,
		repo,
		releases: listed,
		now,
		inspect,
		host,
		gameVersions,
		rescan,
	});
	const everyReleaseOptedOut = result.record === undefined && recorded?.releases.length > 0;

	// Before writing: where a filesystem does not tell the old spelling from the new, the two are one file
	if (canonical !== path) {
		renames.set(line, lineFor({ host, name: repo.full_name }));
		await rm(path, { force: true });
	}

	if (result.record) {
		await fillIcons(result.record, scratch);
		await fillJars(result.record, scratch);
		const readme = await readmeOf({ host, name, repo, recorded });
		const current = repo.full_name ?? name;
		const text = readmeText(host, current, readme);
		const key = lineFor({ host, name: current });
		const looked = checks.get(key) ?? {};
		// When each was last looked at, from checks.json; a record from before it kept them still carries its own
		const seen = {
			...recorded,
			contributorsChecked: looked.contributors ?? recorded?.contributorsChecked,
			fundingChecked: looked.funding ?? recorded?.fundingChecked,
			picturesChecked: looked.pictures ?? recorded?.picturesChecked,
		};
		const countedAt = holdCounts(result.record, recorded, looked.counts, now, COUNTS_EVERY) ? now : looked.counts;

		if (countedAt === now && HOSTS[host].issues) {
			result.record.issues = issuesOf(await HOSTS[host].issues(current, repo));
		}
		const contributed =
			host === 'github' ? await contributorsOf({ name: current, recorded: seen, now, people, readme: text }) : {};
		const files = await filesOf({ host, name: current, checked: seen.picturesChecked, now });
		const picturesChecked = files ? now : seen.picturesChecked;
		const { contributorsChecked, fundingChecked, ...kept } = {
			...result.record,
			readme,
			readmeSummary: await readmeSummaryOf({ host, name, repo, recorded, readme }),
			...(await fundingOf({
				host,
				name: current,
				recorded: seen,
				now,
				owners,
				readme: text,
				contributors: contributed.contributors,
			})),
			pictures: files ? pictureFiles(files) : recorded?.pictures,
			...(await docsKept({
				files,
				record: result.record,
				recorded,
				checked: seen.picturesChecked,
				readme,
				markdown: text,
			})),
			...contributed,
			history: HISTORY,
		};

		checks.set(key, {
			...(contributorsChecked ? { contributors: contributorsChecked } : {}),
			...(fundingChecked ? { funding: fundingChecked } : {}),
			...(picturesChecked ? { pictures: picturesChecked } : {}),
			...(countedAt ? { counts: countedAt } : {}),
		});
		await writeJson(canonical, kept);
	} else if (everyReleaseOptedOut) {
		await rm(canonical, { force: true });
	}

	return result.events;
};

/** Jars a throttled rescan reads again in one crawl, so new releases never wait behind it. */
export const RESCAN_SHARE = 200;

/**
 * Whether to read a jar again that an older scanner read: every one for a full rescan, a share each crawl for a
 * throttled one, and none otherwise. Old findings stay valid; a rescan is asked for, never assumed.
 */
export const rescanner = (mode, share = RESCAN_SHARE) => {
	if (mode === 'full') return () => true;
	if (mode !== 'throttled') return () => false;

	let left = share;

	return () => left-- > 0;
};

/** Repositories asked about in one GraphQL query; a hundred with their details and newest release cost a point or two. */
export const RELEASE_BATCH = 100;

/** Queries asked at once: each takes seconds, and tens of thousands of repositories make hundreds of them. */
const RELEASE_QUERIES = 4;

/**
 * The most of a crawl's time its release check may take. It takes half an hour, a hundred repositories to a query, and
 * counted outside the crawl's time it ran every crawl past its step's limit; past this share, the rest are read in full
 * in their turn, as a failed query's are.
 */
export const CHECK_SHARE = 2 / 3;

/** How long a repository whose releases look unchanged goes before they are read in full anyway. */
export const FULL_READ_DAYS = 7;

/**
 * Whether a repository's releases are as the crawl last read them: the same newest release with as many assets, read
 * in full within FULL_READ_DAYS, and the repository still under this name. An asset added to an older release, or
 * downloads counted since, wait for the full read.
 */
export const isSteady = (node, line, cached, now = Date.now()) => {
	const newest = node.releases.nodes[0];

	return (
		node.nameWithOwner.toLowerCase() === line.toLowerCase() &&
		now - cached.fetched < FULL_READ_DAYS * DAY &&
		newest?.tagName === cached.tags[0] &&
		Math.min(newest?.releaseAssets.totalCount ?? 0, ASSETS) === Math.min(cached.newestAssets, ASSETS)
	);
};

/**
 * Each GitHub repository the crawl has read releases of, checked a hundred at a time over GraphQL: those whose newest
 * release it has not read are `changed`, crawled first, rather than when their turn comes; those whose releases are as
 * it read them are `steady`, by their details as the check read them, and are refreshed from those alone. A query that
 * fails leaves its repositories to be read in full in their turn.
 */
export const checkReleases = async ({
	lines,
	known = github.cachedReleases,
	ask = github.graphql,
	sleep = Bun.sleep,
	log = console.log,
	now = Date.now(),
	until = Infinity,
	clock = Date.now,
}) => {
	const checking = [];

	for (const line of lines) {
		if (line.includes(':')) continue;

		const cached = await known(line);

		if (cached) checking.push({ line, cached });
	}

	log(`Asking GitHub about the newest release of ${checking.length} repositories, ${RELEASE_BATCH} to a query`);

	const changed = new Set();
	const steady = new Map();
	const batches = [];
	let limited = false;

	for (let at = 0; at < checking.length; at += RELEASE_BATCH) batches.push(checking.slice(at, at + RELEASE_BATCH));

	const work = async () => {
		// Its time and the limit are looked at before a batch is taken, so one taken is always asked
		while (!limited && clock() < until && batches.length > 0) {
			const batch = batches.shift();

			try {
				const data = await github.waitingOut(() => ask(detailsQuery(batch.map(({ line }) => line))), sleep);

				batch.forEach(({ line, cached }, index) => {
					const node = data[`r${index}`];

					if (!node) return;

					const newest = node.releases.nodes[0]?.tagName;

					if (newest !== undefined && !cached.tags.includes(newest)) changed.add(line);
					else if (isSteady(node, line, cached, now)) steady.set(line, repoOf(node));
				});
			} catch (error) {
				log(`Left ${batch.length} repositories to their turn: ${error.message}`);

				if (error instanceof RateLimited) limited = true;
			}
		}
	};

	await Promise.all(Array.from({ length: RELEASE_QUERIES }, work));

	// Unasked at its time limit, these are read in full in their turn, as those a failed query leaves are
	const unasked = batches.reduce((sum, batch) => sum + batch.length, 0);

	if (unasked > 0 && clock() >= until) log(`Left ${unasked} repositories to their turn: the check's time ran out`);

	log(
		`${changed.size} have a release the index has not read, crawled first; ${steady.size} have releases as it read them, refreshed from this check alone`,
	);

	return { changed, steady };
};

/** How long to wait for the rate limit to reset, or undefined when the reset comes too late to crawl on. */
export const waitForReset = (resetAt, deadline, now = Date.now()) =>
	resetAt + 5000 < deadline ? Math.max(resetAt + 5000 - now, 0) : undefined;

const count = number => number.toLocaleString('en-US');

/** Where the crawl spent the GitHub rate limit, which counts only requests answered in full. */
export const spendingLine = ({ full, unchanged, remaining, resetAt }) => {
	const kinds = Object.entries(full).sort(([, a], [, b]) => b - a);
	const total = kinds.reduce((sum, [, number]) => sum + number, 0);
	const breakdown =
		kinds.length > 0 ? ` (${kinds.map(([kind, number]) => `${kind} ${count(number)}`).join(', ')})` : '';
	const left = remaining === undefined ? '' : `; ${count(remaining)} left until ${new Date(resetAt).toISOString()}`;

	return `GitHub answered ${count(total)} requests in full${breakdown} and ${count(unchanged)} unchanged, which the rate limit does not count${left}`;
};

/** Repositories crawled at once: most of a crawl is waiting on hosts, and GitHub asks that few requests be concurrent. */
const PARALLEL = 6;

const minutes = wait => `${Math.ceil(wait / 60_000)} ${Math.ceil(wait / 60_000) === 1 ? 'minute' : 'minutes'}`;

/**
 * Crawls each repository in order, `parallel` at a time. A host that answers with its rate limit has the rest of its
 * repositories set aside, so one host's limit holds back no other's; they are crawled once it lifts, while that is inside the time
 * budget, and first in the next crawl when it is not.
 */
/**
 * The longest one repository may take. Each request has its own limit, but a repository is many of them, and a worker
 * held on one past the deadline holds the whole crawl there.
 */
export const REPO_LIMIT = 15 * 60 * 1000;

/** Gists are asked for with no token, under an allowance apart from the repositories', so one runs out without the other. */
const HOST_NAMES = { ...HOST_TITLES, gist: 'Gist' };

/** The host whose rate limit a line is read under. */
const limitedBy = line => {
	if (GIST_LINE.test(line)) return 'gist';
	if (MODRINTH_LINE.test(line)) return 'modrinth';

	return parseLine(line).host;
};

class TookTooLong extends Error {}

const within = (work, limit) => {
	let timer;

	return Promise.race([
		work.finally(() => clearTimeout(timer)),
		new Promise((_, reject) => {
			timer = setTimeout(() => reject(new TookTooLong(`took longer than ${limit / 60_000} minutes`)), limit);
		}),
	]);
};

export const crawlEach = async (
	repos,
	{ crawlRepo, deadline, parallel = 1, sleep = Bun.sleep, beforeWait = async () => {}, repoLimit = REPO_LIMIT },
) => {
	const failures = [];
	const stopped = [];
	const slow = [];
	const limits = new Map();
	let waiting = repos;
	let outOfTime = false;

	while (waiting.length > 0) {
		const later = [];
		const visit = async line => {
			const host = limitedBy(line);

			if (Date.now() > deadline || limits.get(host)?.resetAt > Date.now()) {
				later.push(line);

				return;
			}

			const byBudget = deadline - Date.now() < repoLimit;

			try {
				await within(crawlRepo(line), byBudget ? deadline - Date.now() : repoLimit);
			} catch (error) {
				if (error instanceof TookTooLong && byBudget) {
					outOfTime = true;
					later.push(line);

					return;
				}

				if (error instanceof TookTooLong) {
					slow.push(line);
					console.log(`set aside ${line} :: ${error.message}`);

					return;
				}

				if (!(error instanceof RateLimited)) {
					failures.push(line);
					console.error(`failed  ${line} :: ${error.message}`);

					return;
				}

				if (!(limits.get(host)?.resetAt > Date.now()))
					console.log(`Setting the rest from ${HOST_NAMES[host]} aside at its rate limit; ${error.message}`);

				limits.set(host, error);
				later.push(line);
			}
		};
		let next = 0;

		await Promise.all(
			Array.from({ length: Math.min(parallel, waiting.length) }, async () => {
				while (next < waiting.length) await visit(waiting[next++]);
			}),
		);

		if (later.length === 0) break;

		if (outOfTime || Date.now() > deadline) {
			stopped.push(
				`Stopped at the time budget with ${later.length} of ${repos.length} left; they are crawled first next time`,
			);

			break;
		}

		const hosts = [...new Set(later.map(limitedBy))];
		const first = hosts.toSorted((a, b) => limits.get(a).resetAt - limits.get(b).resetAt)[0];
		const wait = waitForReset(limits.get(first).resetAt, deadline);

		if (wait === undefined) {
			for (const host of hosts) {
				const left = later.filter(line => limitedBy(line) === host).length;

				stopped.push(
					`${limits.get(host).message}, past the time budget; ${left} of ${HOST_NAMES[host]}'s repositories are crawled first next time`,
				);
			}

			break;
		}

		console.log(
			`Waiting ${minutes(wait)} for ${HOST_NAMES[first]}'s rate limit, with ${later.length} ${later.length === 1 ? 'repository' : 'repositories'} set aside`,
		);
		await beforeWait();
		await sleep(wait);
		waiting = later;
	}

	if (slow.length > 0) {
		stopped.push(
			`Set aside ${slow.join(', ')}: ${slow.length === 1 ? 'it' : 'each'} took longer than ${repoLimit / 60_000} minutes, and is left for a later crawl`,
		);
	}

	return { failures, stopped };
};

const PACKS = join(DATA, 'packs');

/** The packs players asked the index to list, one line each as packs.txt has them; discovery never rewrites it. */
export const SUBMITTED_PACKS = 'submitted-packs.txt';

/** Each pack's page: the listing's entry, and every mod it names with where it comes from. */
const PACK_PAGES = join(DATA, 'pack-pages');

export const packRecordPath = name =>
	join(PACKS, `${name.replace(GIST_LINE, 'gist/$1').replace(MODRINTH_LINE, 'modrinth.com/$1/$2')}.json`);

/**
 * The most of a crawl's time packs are read in, before the mods take the rest: a backlog of mods would otherwise spend
 * every crawl's whole budget, and no pack would be read at all.
 */
const PACK_SHARE = 1 / 6;

/**
 * The packs the crawl reads: the repositories found or submitted, those known only from a Modrinth modpack's source
 * link, and the Modrinth modpacks listed from Modrinth itself.
 */
const readPackLines = async () => {
	const onGitHub = line => !line.includes(':') || GIST_LINE.test(line);

	return {
		found: [...new Set([...(await readLines('packs.txt')), ...(await readLines(SUBMITTED_PACKS))])].filter(onGitHub),
		fromModrinth: (await readLines('modrinth-packs.txt')).filter(onGitHub),
		onModrinth: (await readLines(MODRINTH_PACKS)).filter(line => MODRINTH_LINE.test(line)),
	};
};

/**
 * When GitHub was last asked for a repository's details, from the request cache kept between crawls: 0 for a line on
 * another host or a gist, which that cache does not keep, and for any line when the cache was lost. A read that failed
 * after GitHub answered still counts as asked.
 */
const lastAsked = async line => (line.includes(':') ? 0 : await github.lastFetched(github.repositoryPath(line)));

const agesOf = async lines => new Map(await Promise.all(lines.map(async line => [line, await lastAsked(line)])));

/**
 * The pack records no listed line writes: a repository dropped from every list, and a record spelled in another case
 * than the line the crawl keeps, unless the disk does not tell case apart and the variant is that line's own file.
 */
export const orphanedPacks = (files, kept) => {
	const present = new Set(files);
	const listed = new Map(kept.map(path => [path.toLowerCase(), path]));

	return files.filter(file => {
		const path = listed.get(file.toLowerCase());

		return path === undefined || (path !== file && present.has(path));
	});
};

/**
 * Read each pack once, before the mods and within PACK_SHARE of the time budget: the repositories found on GitHub before
 * any known only from Modrinth, within each the one GitHub was least recently asked about first, and last the modpacks
 * listed from Modrinth itself. A pack with nothing left to read loses its record, and so does one no list names any
 * more.
 */
const crawlPacks = async ({ deadline, scratch, parallel }) => {
	const withheld = await readWithheld(DATA);
	const kept = line => withheldReason(withheld, line) === undefined;
	const { found: allFound, fromModrinth: allFromModrinth, onModrinth: allOnModrinth } = await readPackLines();
	const found = allFound.filter(kept);
	const fromModrinth = allFromModrinth.filter(kept);
	const onModrinth = allOnModrinth.filter(kept);
	const ages = await agesOf([...found, ...fromModrinth]);
	const projects = await modrinthPacksNamed(onModrinth);
	const listed = [...crawlOrder(found, fromModrinth, line => ages.get(line)), ...onModrinth];
	const lines = projects ? listed : listed.filter(line => !MODRINTH_LINE.test(line));
	const asked = new Set(await readLines(SUBMITTED_PACKS));

	if (lines.length > 0) {
		const orphans = orphanedPacks(await packFiles(), listed.map(packRecordPath));

		await Promise.all(orphans.map(file => rm(file, { force: true })));

		if (orphans.length > 0) console.log(`Removed ${orphans.length} pack records no list names`);

		console.log(`Reading ${lines.length} pack repositories`);
	}

	return crawlEach(lines, {
		deadline,
		parallel,
		beforeWait: () => github.saveCache(),
		crawlRepo: async name => {
			const recorded = await readJson(packRecordPath(name));
			const pack = MODRINTH_LINE.test(name)
				? await crawlModrinthPack(name, {
						recorded,
						scratch: join(scratch, 'packs'),
						project: projects.get(name.match(MODRINTH_LINE)[2]),
					})
				: await crawlPack(name, { recorded, scratch: join(scratch, 'packs'), asked: asked.has(name) });

			if (pack) await writeJson(packRecordPath(name), pack);
			else if (recorded) await rm(packRecordPath(name), { force: true });
		},
	});
};

/**
 * What Modrinth says of each modpack listed from it, by slug, asked a hundred at a time: a pack unchanged since it was
 * read is then kept without another question. When Modrinth cannot be asked, none is, and each keeps its record.
 */
const modrinthPacksNamed = async lines => {
	if (lines.length === 0) return new Map();

	try {
		return await modrinthApi.projectsBySlug(lines.map(line => line.match(MODRINTH_LINE)[2]));
	} catch (error) {
		console.error(`Modrinth packs :: ${error.message}; each is read again next crawl`);

		return undefined;
	}
};

const packFiles = async () =>
	(await readdir(PACKS).catch(() => undefined))
		? [...new Bun.Glob('**/*.json').scanSync(PACKS)].map(file => join(PACKS, file))
		: [];

/** Every pack repository's record on disk. */
export const readPacks = async () => Promise.all((await packFiles()).map(file => Bun.file(file).json()));

export const recordFiles = async () =>
	[...new Bun.Glob('**/*.json').scanSync(join(DATA, 'mods'))].map(file => join(DATA, 'mods', file));

/**
 * What the site reads, from every record and pack on disk: the search, the packs and the tags. Kept apart from the
 * crawl so a crawl stopped partway still leaves the site the records it wrote.
 */
/**
 * Mark each recorded jar the known-bad list names, with the list's reason, and clear the mark it no longer names: a hash
 * added after a jar was read reaches it here, on the next list, rather than only when the jar is read again. Answers
 * whether the record changed.
 */
export const markKnownBad = (record, knownBad) => {
	let changed = false;

	for (const asset of record.releases.flatMap(release => release.assets)) {
		const reason = asset.sha256 === undefined ? undefined : knownBad.get(asset.sha256);

		if (reason === asset.knownBad) continue;

		if (reason === undefined) delete asset.knownBad;
		else asset.knownBad = reason;

		changed = true;
	}

	return changed;
};

/**
 * Remove the records of withheld repositories, mods and packs alike, so a takedown leaves nothing to list. Answers the
 * records and files that remain.
 */
export const dropWithheld = async (files, records, withheld) => {
	const kept = { files: [], records: [] };

	for (const [at, record] of records.entries()) {
		// A gist's line names the gist alone, gist:<id>, though its record's repo is owner/id
		const line =
			record.host === 'gist'
				? `gist:${record.repo.split('/').at(-1)}`
				: lineFor({ host: record.host ?? 'github', name: record.repo });

		if (withheldReason(withheld, line) === undefined) {
			kept.files.push(files[at]);
			kept.records.push(record);
		} else await rm(files[at], { force: true });
	}

	return kept;
};

/** A file a page or a launcher always asks for, written empty while there is nothing to put in it, or left as it is. */
export const keepPresent = async (path, empty) => {
	if (!(await Bun.file(path).exists())) await writeJson(path, empty);
};

export const writeLists = async () => {
	const withheld = await readWithheld(DATA);
	const found = await recordFiles();
	const { files, records } = await dropWithheld(
		found,
		await Promise.all(found.map(file => Bun.file(file).json())),
		withheld,
	);
	const knownBad = new Map(
		(await readJson(join(DATA, 'known-bad.json'), [])).map(entry => [entry.sha256, entry.reason]),
	);

	for (const [at, record] of records.entries()) if (markKnownBad(record, knownBad)) await writeJson(files[at], record);

	// Which records' releases changed, so a launcher asks only for those; after the marks, which change what it installs
	const now = new Date().toISOString();
	const seen = track(
		await readSeen(DATA),
		new Map(records.map((record, at) => [relative(DATA, files[at]), fingerprint(record)])),
		now,
	);

	await Bun.write(join(DATA, SEEN), seenText(seen));
	await writeJson(join(DATA, CHANGES), changesOf(seen, now));
	await writeReleases(DATA, new Map(records.map((record, at) => [relative(DATA, files[at]), record])), seen, now);

	const themes = themesOf(records);
	const search = buildSearch(
		records,
		themes,
		await readJson(join(DATA, 'sources.json'), {}),
		await readJson(join(DATA, DONATIONS), {}),
		await readJson(join(DATA, modrinthApi.MODRINTH_VERSIONS), {}),
	);
	const packFileList = await packFiles();
	const { records: packs } = await dropWithheld(
		packFileList,
		await Promise.all(packFileList.map(file => Bun.file(file).json())),
		withheld,
	);

	const built = buildPacks(packs, search, records, await readJson(join(DATA, 'modrinth-ids.json'), {}));

	await writeJsonLines(join(DATA, 'search.json'), withPackCounts(search, built));
	await Bun.write(join(DATA, 'providers.json'), providersText(buildProviders(search)));

	await writeJsonLines(
		join(DATA, 'packs.json'),
		built.map(({ mods, ...listed }) => listed),
	);
	await rm(PACK_PAGES, { recursive: true, force: true });

	for (const pack of built) await writeJson(join(PACK_PAGES, `${packPage(pack)}.json`), pack);
	await writeJson(join(DATA, 'tags.json'), themes.themes);
	await writeJson(join(DATA, 'index.json'), manifest());
	// Every mod page asks for it; until an author's explanation is approved it would answer 404
	await keepPresent(join(DATA, 'explanations.json'), {});
	await pruneIcons(records);
	await pruneWords(
		DATA,
		files.map(file => relative(DATA, file)),
	);

	return { records, packs };
};

export const crawl = async ({ only, rescan: rescanMode = process.env.CRAWL_RESCAN } = {}) => {
	// A crawl the runner kills commits nothing, so it stops itself while there is time to commit: its time runs from here,
	// as the step's does, and the release check below takes a share of it
	const started = Date.now();
	const minutes = Number(process.env.CRAWL_MINUTES ?? Infinity);
	const deadline = started + minutes * 60_000;
	const now = new Date().toISOString();
	const known = await readRenames();
	const found = currentLines(only ?? (await readRepos()), known);
	const fromModrinth = only ? [] : currentLines(await readModrinthRepos({ resting: true }), known);
	const ages = await agesOf([...found, ...fromModrinth]);
	const modrinthIds = await readJson(join(DATA, 'modrinth-ids.json'), {});
	const demand = packDemand(await readPacks(), modrinthIds);
	const { changed, steady } = only
		? { changed: new Set(), steady: new Map() }
		: await checkReleases({
				lines: uniqueRepositories([
					...found,
					...fromModrinth,
					...(await readPackLines().then(({ found: packs, fromModrinth: linked }) => [...packs, ...linked])),
				]),
				until: Math.min(deadline, started + minutes * CHECK_SHARE * 60_000),
			});
	const noJars = only ? {} : await readNoJars();
	const optedOut = new Map(Object.entries(await readOptedOut()));
	const checks = await readChecks(DATA);
	const withheld = await readWithheld(DATA);
	const notResting = line =>
		(!restingOn(noJars[line]) || changed.has(line)) &&
		(only !== undefined || !optedOutOn(optedOut.get(line))) &&
		withheldReason(withheld, line) === undefined;
	const repos = crawlOrder(
		found.filter(notResting),
		fromModrinth.filter(notResting),
		line => ages.get(line),
		demand,
		changed,
	);

	github.holdSteady(steady);
	github.planRepositories(repos.filter(line => !line.includes(':') && !steady.has(line)));
	const knownBad = new Map(
		(await readJson(join(DATA, 'known-bad.json'), [])).map(entry => [entry.sha256, entry.reason]),
	);
	const scratch = await mkdtemp(join(tmpdir(), 'ender-index-'));
	const inspect = inspector(scratch, knownBad);
	const rescan = rescanner(rescanMode);

	if (rescanMode === 'full' || rescanMode === 'throttled')
		console.log(
			`Rescanning jars an older scanner read: ${rescanMode === 'full' ? 'all of them' : `up to ${RESCAN_SHARE}`}`,
		);
	const gameVersions = await releasedGameVersions();
	// An owner's FUNDING.yml stands for each of their repositories without one, so it is read once a crawl
	const owners = new Map();
	const people = new Map();
	const renames = new Map();

	console.log(
		`Crawling ${repos.length === 1 ? 'one repository' : `${repos.length} repositories`}; each new release jar is downloaded and scanned, so this takes a while`,
	);

	let outcome;
	let packOutcome = { failures: [], stopped: [] };
	const parallel = Number(process.env.CRAWL_PARALLEL ?? PARALLEL);
	// CRAWL_PART=packs reads the pack repositories alone, with the whole budget, and no mod
	const packsOnly = process.env.CRAWL_PART === 'packs';

	try {
		if (!only) {
			packOutcome = await crawlPacks({
				deadline: packsOnly ? deadline : Math.min(deadline, Date.now() + minutes * PACK_SHARE * 60_000),
				scratch,
				parallel,
			});
		}

		outcome = await crawlEach(packsOnly ? [] : repos, {
			deadline,
			parallel,
			beforeWait: () => github.saveCache(),
			crawlRepo: async fullName => {
				for (const event of await crawlOne(fullName, {
					now,
					inspect,
					gameVersions,
					scratch,
					owners,
					people,
					renames,
					optedOut,
					rescan,
					checks,
				})) {
					console.log(
						[event.type.padEnd(7), event.repo, event.tag, event.asset, event.error && `:: ${event.error}`]
							.filter(Boolean)
							.join(' '),
					);
				}
			},
		});
	} finally {
		await rm(scratch, { recursive: true, force: true });
		await github.saveCache();
	}

	for (const line of [...outcome.stopped, ...packOutcome.stopped]) console.log(line);

	console.log(spendingLine(github.spent()));

	const { asked, failed, waits } = github.batchesAsked();

	if (asked > 0)
		console.log(
			`GraphQL answered ${asked - failed} of ${asked} batches of repositories, waiting out its short limit ${waits} times; the rest went to REST`,
		);

	if (renames.size > 0) {
		await writeJson(
			join(DATA, RENAMES),
			Object.fromEntries(
				Object.entries({ ...known, ...Object.fromEntries(renames) }).sort(([a], [b]) => a.localeCompare(b)),
			),
		);
		console.log(`${renames.size === 1 ? 'One repository was' : `${renames.size} repositories were`} found renamed`);
	}

	await writeJson(join(DATA, OPTED_OUT), Object.fromEntries([...optedOut].sort(([a], [b]) => a.localeCompare(b))));
	await writeChecks(DATA, checks);

	const { records, packs } = await writeLists();

	console.log(`${records.length} repositories indexed; ${outcome.failures.length} could not be crawled`);
	console.log(`${packs.length} packs listed; ${packOutcome.failures.length} pack repositories could not be read`);

	return outcome.failures.length + packOutcome.failures.length > 0 ? 1 : 0;
};

if (import.meta.main) process.exit(await crawl({ only: process.argv.length > 2 ? process.argv.slice(2) : undefined }));
