import { mkdir, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { readEntryJson } from 'ender-launcher/archive';
import { CURSEFORGE_INSTANCE, curseforgeInstance } from 'ender-launcher/curseforgeInstance';
import { CURSEFORGE_MANIFEST, curseforgeManifest } from 'ender-launcher/curseforgeManifest';
import { ENDER_PACK, parseEnderPack } from 'ender-launcher/enderPack';
import { packwizMetafiles, packwizPack } from 'ender-launcher/packwiz';

import * as curseforgeApi from './curseforge';
import { fetchSteady, limitedBy } from './fetch';
import * as github from './github';
import * as modrinthApi from './modrinth';
import { lineOf, projectsByHash, projectsById } from './modrinth';
import { optsOut } from './optOut';
import { rawUrl } from './raw';

/** The largest .mrpack downloaded whole, when its host will not serve it by ranges. */
export const MRPACK_LIMIT = 100 * 1024 * 1024;

const MRPACK_INDEX = 'modrinth.index.json';

const METAFILES_AT_ONCE = 8;

/**
 * A file at the head of a repository's default branch, or undefined when it has none. GitHub's raw files answer 429 to
 * a burst of them, which the crawl waits out or leaves for next time like any rate limit, not a failure of the pack.
 */
export const fileAt = async (name, path, { fetching = fetchSteady } = {}) => {
	const response = await fetching(rawUrl('github', name, path));

	if (response.status === 404) return undefined;
	if (response.status === 429) throw limitedBy('GitHub', response);
	if (!response.ok) throw new Error(`${path} answered ${response.status}`);

	return response.text();
};

/** The mods of a packwiz pack, each as its .pw.toml names it: by name, file, link and the site it is updated from. */
const packwizMods = async (name, index, read) => {
	const listed = packwizMetafiles(index);
	const metafiles = listed.length > 0 ? listed : (await github.filesOf(name)).filter(path => path.endsWith('.pw.toml'));
	const sources = new Array(metafiles.length);
	let next = 0;

	// Several at a time: a pack names a file per mod, two hundred is common, and each is its own request
	await Promise.all(
		Array.from({ length: Math.min(METAFILES_AT_ONCE, metafiles.length) }, async () => {
			while (next < metafiles.length) {
				const at = next++;

				sources[at] = await read(name, metafiles[at]);
			}
		}),
	);

	const mods = [];

	for (const [at, source] of sources.entries()) {
		if (source === undefined) continue;

		const mod = Bun.TOML.parse(source);

		if (typeof mod.filename !== 'string' || mod.filename === '') continue;

		const kind = ['resourcepacks', 'shaderpacks'].find(folder => metafiles[at].startsWith(`${folder}/`));

		mods.push({
			name: mod.name,
			file: mod.filename,
			...(kind ? { kind } : {}),
			...(mod.option?.optional === true
				? {
						optional: true,
						...(typeof mod.option.description === 'string' ? { description: mod.option.description } : {}),
						...(mod.option.default === true ? { default: true } : {}),
					}
				: {}),
			...(mod.download?.url ? { url: mod.download.url } : {}),
			...(mod.side && mod.side !== 'both' ? { side: mod.side } : {}),
			...(mod.update?.modrinth?.['mod-id'] ? { modrinth: mod.update.modrinth['mod-id'] } : {}),
			...(mod.update?.curseforge?.['project-id'] ? { curseforge: String(mod.update.curseforge['project-id']) } : {}),
			...(mod.download?.['hash-format'] === 'sha1' && mod.download.hash
				? { sha1: mod.download.hash.toLowerCase() }
				: {}),
		});
	}

	return mods;
};

/** The newest release attaching a .mrpack, and that file. */
const mrpackRelease = releases => {
	for (const release of releases) {
		if (release.draft) continue;

		const asset = release.assets.find(candidate => candidate.name.endsWith('.mrpack'));

		if (asset) return { release, asset };
	}

	return undefined;
};

/** A .mrpack's index: its name and version, the game and loader it is for, and the files it fetches. */
/** Bytes from..to of a file, by an HTTP range: the host answers 206 with just those, or the read fails. */
const bytesOf = async (url, from, to) => {
	const response = await fetchSteady(url, { headers: { range: `bytes=${from}-${to}` } });

	if (response.status !== 206) throw new Error(`answered ${response.status} to a range`);

	return new Uint8Array(await response.arrayBuffer());
};

/** A zip's tail holds its directory; this much of it is read first, enough for any pack's. */
const ZIP_TAIL = 256 * 1024;

/**
 * One file of a zip on a host that serves byte ranges, read without downloading the rest: the directory at its end,
 * then that entry alone. A pack's index is a few hundred kilobytes in an archive of up to a gigabyte of overrides.
 */
export const zipEntryByRanges = async (url, size, name, { read = bytesOf } = {}) => {
	const start = Math.max(0, size - ZIP_TAIL);
	const tail = await read(url, start, size - 1);
	const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
	let end = -1;

	for (let at = tail.length - 22; at >= 0; at--) {
		if (view.getUint32(at, true) === 0x06054b50) {
			end = at;
			break;
		}
	}

	if (end < 0) throw new Error('no zip directory at its end');

	const entries = view.getUint16(end + 10, true);
	const directorySize = view.getUint32(end + 12, true);
	const directoryAt = view.getUint32(end + 16, true);

	if (directoryAt === 0xffffffff) throw new Error('a zip64 archive');

	const directory =
		directoryAt >= start
			? tail.subarray(directoryAt - start, directoryAt - start + directorySize)
			: await read(url, directoryAt, directoryAt + directorySize - 1);
	const listing = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
	const decoder = new TextDecoder();

	for (let at = 0, seen = 0; seen < entries; seen++) {
		const method = listing.getUint16(at + 10, true);
		const compressed = listing.getUint32(at + 20, true);
		const nameLength = listing.getUint16(at + 28, true);
		const extraLength = listing.getUint16(at + 30, true);
		const commentLength = listing.getUint16(at + 32, true);
		const localAt = listing.getUint32(at + 42, true);
		const entryName = decoder.decode(directory.subarray(at + 46, at + 46 + nameLength));

		if (entryName === name) {
			const header = await read(url, localAt, localAt + 29);
			const local = new DataView(header.buffer, header.byteOffset, header.byteLength);
			const dataAt = localAt + 30 + local.getUint16(26, true) + local.getUint16(28, true);
			const data = compressed > 0 ? await read(url, dataAt, dataAt + compressed - 1) : new Uint8Array();

			if (method === 0) return data;
			if (method === 8) return Bun.inflateSync(data);

			throw new Error(`${name} is compressed by method ${method}`);
		}

		at += 46 + nameLength + extraLength + commentLength;
	}

	throw new Error(`no ${name} in it`);
};

/** A .mrpack that came down whole and does not open as one: its author's to fix, not a crawl that failed. */
class Unopened extends Error {}

/** What an mrpack record holds: 2 keeps its resource and shader packs and optional files. */
const MRPACK_SHAPE = 2;

const readMrpack = async (asset, scratch) => {
	try {
		return JSON.parse(
			new TextDecoder().decode(await zipEntryByRanges(asset.browser_download_url, asset.size, MRPACK_INDEX)),
		);
	} catch (error) {
		if (asset.size > MRPACK_LIMIT) {
			throw new Error(
				`${asset.name} could not be read by ranges (${error.message}), and at ${asset.size} bytes is past the ${MRPACK_LIMIT} downloaded whole`,
				{ cause: error },
			);
		}
	}

	await mkdir(scratch, { recursive: true });

	const path = join(scratch, `${asset.id}.mrpack`);

	try {
		const response = await fetchSteady(asset.browser_download_url);

		if (!response.ok) throw new Error(`${asset.name} answered ${response.status}`);

		await Bun.write(path, response);

		const index = await readEntryJson(path, MRPACK_INDEX).catch(error => {
			throw new Unopened(`${asset.name} does not open: ${error.message}`, { cause: error });
		});

		if (index === undefined) throw new Unopened(`${asset.name} has no ${MRPACK_INDEX}`);

		return index;
	} finally {
		await rm(path, { force: true });
	}
};

const MRPACK_LOADERS = { 'fabric-loader': 'fabric', 'quilt-loader': 'quilt', forge: 'forge', neoforge: 'neoforge' };

/** Where Modrinth serves a project's files, by the project's id. */
const MODRINTH_FILE = /^https:\/\/cdn\.modrinth\.com\/data\/([^/]+)\//;

/**
 * What Modrinth knows of a pack's mods, written onto each: the project a file is, by its link or else by its SHA-1, as
 * for a CurseForge mod Modrinth also has, and that project's name and source. Modrinth not answering leaves them as
 * the pack named them.
 */
export const describeMods = async (mods, { projectsByHash: byHash, projectsById: byId }) => {
	try {
		for (const mod of mods) mod.modrinth ??= mod.url?.match(MODRINTH_FILE)?.[1];

		const unnamed = mods.filter(mod => !mod.modrinth && mod.sha1);
		const found = await byHash([...new Set(unnamed.map(mod => mod.sha1))]);

		for (const mod of unnamed) if (found.has(mod.sha1)) mod.modrinth = found.get(mod.sha1);

		const described = await byId([...new Set(mods.map(mod => mod.modrinth).filter(Boolean))]);

		for (const mod of mods) {
			const project = described.get(mod.modrinth);

			if (!project) continue;

			mod.slug = project.slug;
			mod.title = project.title;
			if (project.source) mod.source = project.source;
		}
	} catch (error) {
		console.error(`Modrinth did not describe a pack's mods :: ${error.message}`);
	}
};

/**
 * What CurseForge knows of a pack's mods Modrinth does not have, written onto each by its CurseForge project: its name,
 * summary, icon and source. CurseForge not answering, or no key to ask it with, leaves them as the pack named them.
 */
export const describeCurseforge = async (mods, { projectsById: byId }) => {
	const unknown = mods.filter(mod => mod.curseforge && !mod.modrinth);

	if (unknown.length === 0) return;

	try {
		const described = await byId(unknown.map(mod => mod.curseforge));

		for (const mod of unknown) {
			const project = described.get(mod.curseforge);

			if (!project) continue;

			if (project.title) mod.title = project.title;
			if (project.summary) mod.summary = project.summary;
			if (project.icon) mod.icon = project.icon;
			if (project.source) mod.source ??= project.source;
		}
	} catch (error) {
		console.error(`CurseForge did not describe a pack's mods :: ${error.message}`);
	}
};

/**
 * A file the pack's author wrote, parsed, or undefined when it does not parse: that is the pack's to fix, not a crawl
 * that failed, so it is said by name and the pack is read for what else it has.
 */
const authored = (name, file, parse) => {
	try {
		return parse();
	} catch (error) {
		console.error(`unread  ${name} ${file} :: ${error.message}`);

		return undefined;
	}
};

/** The topics a repository of .mrpack releases goes by; a release's files cannot be searched for. */
export const PACK_TOPICS = ['minecraft-modpack', 'mrpack', 'packwiz'];

/** How a repository calls itself a modpack in its name or description. */
export const CALLS_ITSELF_A_MODPACK = /modpack/i;

/**
 * Whether a repository's CurseForge files, its instance file and its manifest, are read as its pack: only when a player
 * listed it, or its topics, name or description say it is a modpack, as a great many repositories keep an instance
 * file for a player's own game, and a manifest.json is as often a web app's.
 */
export const readsCurseForgeOf = (repo, { asked = false } = {}) =>
	asked ||
	(repo.topics ?? []).some(topic => PACK_TOPICS.includes(topic)) ||
	CALLS_ITSELF_A_MODPACK.test(repo.full_name?.split('/')[1] ?? '') ||
	CALLS_ITSELF_A_MODPACK.test(repo.description ?? '');

/** A CurseForge instance file as the index keeps a pack: each mod, resource and shader pack by its CurseForge project. */
const instanceFormat = instance => ({
	...(instance.name ? { name: instance.name } : {}),
	...(instance.author ? { author: instance.author } : {}),
	minecraft: instance.minecraft,
	loader: instance.loader.type,
	...(instance.loader.version ? { loaderVersion: instance.loader.version } : {}),
	mods: instance.installs.map(install => ({
		...(install.name ? { name: install.name } : {}),
		...(install.fileName ? { file: install.fileName } : {}),
		...(install.kind === 'mods' ? {} : { kind: install.kind }),
		...(install.optional ? { optional: true } : {}),
		curseforge: install.project,
		...(install.sha1 ? { sha1: install.sha1 } : {}),
	})),
});

/**
 * A CurseForge manifest as the index keeps a pack: each file by its CurseForge project, which says no more of it, so a
 * resource pack it names is told as a mod.
 */
const manifestFormat = manifest => ({
	...(manifest.name ? { name: manifest.name } : {}),
	...(manifest.version ? { version: manifest.version } : {}),
	...(manifest.author ? { author: manifest.author } : {}),
	minecraft: manifest.minecraft,
	loader: manifest.loader.type,
	...(manifest.loader.version ? { loaderVersion: manifest.loader.version } : {}),
	mods: manifest.files.map(file => ({ curseforge: file.project, ...(file.optional ? { optional: true } : {}) })),
});

/**
 * The formats read from the head of a pack's default branch: an ender pack, a packwiz pack with its mods, and, when
 * `curseforge` allows it, a CurseForge instance file and a CurseForge manifest.
 */
const readHeadFormats = async (name, read, { curseforge = false } = {}) => {
	const formats = {};
	const enderSource = await read(name, ENDER_PACK);
	const ender = enderSource === undefined ? undefined : authored(name, ENDER_PACK, () => parseEnderPack(enderSource));

	if (ender) formats.ender = ender;

	const packwizSource = await read(name, 'pack.toml');
	const pack = packwizSource === undefined ? undefined : authored(name, 'pack.toml', () => packwizPack(packwizSource));

	if (pack) {
		const index = (await read(name, pack.index)) ?? '';

		formats.packwiz = {
			name: pack.name,
			...(pack.version ? { version: pack.version } : {}),
			...(pack.author ? { author: pack.author } : {}),
			minecraft: pack.minecraft,
			loader: pack.loader.type,
			...(pack.loader.version ? { loaderVersion: pack.loader.version } : {}),
			mods: await packwizMods(name, index, read),
		};
	}

	if (!curseforge) return formats;

	const instanceSource = await read(name, CURSEFORGE_INSTANCE);
	const found =
		instanceSource === undefined
			? undefined
			: authored(name, CURSEFORGE_INSTANCE, () => curseforgeInstance(instanceSource));

	if (found) formats['curseforge-instance'] = instanceFormat(found);

	const manifestSource = await read(name, CURSEFORGE_MANIFEST);
	const manifest =
		manifestSource === undefined
			? undefined
			: authored(name, CURSEFORGE_MANIFEST, () => curseforgeManifest(manifestSource));

	if (manifest) formats.curseforge = manifestFormat(manifest);

	return formats;
};

/**
 * A .mrpack as the index keeps it: the one recorded, while it is the same file read in the same shape, and otherwise
 * its index read again, with where it was found. A record read before it kept resource and shader packs and optional
 * files is read again, once. A file that does not open is said by name, as any file a pack's author wrote that does
 * not parse is, and the one read before it is kept, or none.
 */
const mrpackOf = async (name, asset, recorded, scratch, found) => {
	const kept = recorded?.formats?.mrpack;

	if (kept?.asset === found.asset && kept.shape === MRPACK_SHAPE) return kept;

	let index;

	try {
		index = await readMrpack(asset, scratch);
	} catch (error) {
		if (!(error instanceof Unopened)) throw error;

		console.error(`unread  ${name} .mrpack :: ${error.message}`);

		return kept;
	}

	const dependencies = index.dependencies ?? {};
	const loader = Object.keys(MRPACK_LOADERS).find(key => dependencies[key]);

	return {
		name: index.name,
		version: index.versionId,
		minecraft: dependencies.minecraft,
		loader: loader ? MRPACK_LOADERS[loader] : 'vanilla',
		...found,
		...(dependencies[loader] ? { loaderVersion: dependencies[loader] } : {}),
		shape: MRPACK_SHAPE,
		mods: (index.files ?? [])
			.filter(file => /^(mods|resourcepacks|shaderpacks)\//.test(file.path ?? ''))
			.map(file => ({
				file: basename(file.path),
				url: file.downloads?.[0],
				...(file.path.startsWith('mods/') ? {} : { kind: file.path.split('/')[0] }),
				...(file.env?.client === 'optional' ? { optional: true } : {}),
				...(file.hashes?.sha1 ? { sha1: file.hashes.sha1.toLowerCase() } : {}),
			})),
	};
};

/** What Modrinth and CurseForge say of every mod a pack's formats name, written onto each. */
const describeAll = async (formats, modrinth, curseforge) => {
	const described = Object.values(formats).flatMap(format => format.mods.filter(mod => typeof mod === 'object'));

	await describeMods(described, modrinth);
	await describeCurseforge(described, curseforge);
};

/** The Modrinth modpacks listed from Modrinth itself, one pack line each, as discovery writes them. */
export const MODRINTH_PACKS = 'modrinth-modpacks.txt';

/** A pack line naming a Modrinth modpack by its author and slug, as discovery lists one: `modrinth:author/slug`. */
export const MODRINTH_LINE = /^modrinth:([\w-]+)\/([\w.-]+)$/;

/**
 * The fewest downloads a modpack on Modrinth needs to be listed from there: the long tail of packs made for a few
 * friends would outnumber every other pack many times over, and each is a listing every visitor downloads.
 */
export const MODRINTH_PACK_DOWNLOADS = 10_000;

/**
 * The Modrinth modpacks the index lists from Modrinth itself, as pack lines: each downloaded at least
 * MODRINTH_PACK_DOWNLOADS times, whatever source it links, since a linked repository holding no pack the crawl can read
 * would otherwise leave it out. One whose repository is a pack the index lists is left out of the listing by buildPacks.
 */
export const modrinthPackLines = listed =>
	listed
		.filter(project => (project.downloads ?? 0) >= MODRINTH_PACK_DOWNLOADS)
		.map(({ author, slug }) => `modrinth:${author}/${slug}`)
		.filter(line => MODRINTH_LINE.test(line));

/**
 * A Modrinth modpack as the index keeps it: what Modrinth says of it, and its newest version's .mrpack, read only when
 * Modrinth has updated it since. Undefined when Modrinth has it no more, or its newest version carries no .mrpack.
 * `project` is what Modrinth said of it, asked with the rest at once.
 */
export const crawlModrinthPack = async (
	line,
	{
		recorded,
		scratch,
		project,
		versions = modrinthApi.versionsOf,
		modrinth = { projectsByHash, projectsById },
		curseforge = { projectsById: curseforgeApi.projectsById },
	},
) => {
	const [, author, slug] = line.match(MODRINTH_LINE);

	if (project === undefined) return undefined;

	const shown = {
		repo: `${author}/${slug}`,
		host: 'modrinth',
		description: project.description || undefined,
		downloads: project.downloads,
		pushed: project.updated,
		...(project.icon_url ? { picture: project.icon_url } : {}),
		...(project.source_url && lineOf(project.source_url) ? { source: lineOf(project.source_url) } : {}),
	};

	if (recorded?.pushed === project.updated && recorded.formats?.mrpack?.shape === MRPACK_SHAPE)
		return { ...shown, formats: recorded.formats };

	const newest = (await versions(slug)).find(version =>
		version.files?.some(file => file.filename?.endsWith('.mrpack')),
	);
	const file =
		newest?.files.find(found => found.primary && found.filename.endsWith('.mrpack')) ??
		newest?.files.find(found => found.filename.endsWith('.mrpack'));

	if (!file) return undefined;

	const mrpack = await mrpackOf(
		line,
		{ id: newest.id, name: file.filename, size: file.size, browser_download_url: file.url },
		recorded,
		scratch,
		{ tag: newest.version_number, asset: newest.id, url: file.url },
	);

	if (!mrpack) return undefined;

	const formats = { mrpack };

	await describeAll(formats, modrinth, curseforge);

	return { ...shown, formats };
};

const headFormatsOf = ({ formats: { ender, packwiz, 'curseforge-instance': instance, curseforge } = {} }) => ({
	...(ender ? { ender } : {}),
	...(packwiz ? { packwiz } : {}),
	...(instance ? { 'curseforge-instance': instance } : {}),
	...(curseforge ? { curseforge } : {}),
});

/**
 * A pack repository as the index keeps it: what it says of itself, and the pack in each format it has: an ender pack
 * and a packwiz pack at the head of its default branch, and the newest release's .mrpack. The head is read again only
 * once the repository has been pushed to, and a .mrpack already read is not downloaded again. Undefined when it has
 * none of them, or is gone from GitHub.
 */
export const crawlPack = async (
	name,
	{
		recorded,
		scratch,
		modrinth = { projectsByHash, projectsById },
		curseforge = { projectsById: curseforgeApi.projectsById },
		repository = github.repository,
		releases = github.releases,
		read = fileAt,
		asked = false,
	},
) => {
	const gistId = name.match(GIST_LINE)?.[1];

	if (gistId) return gistPack(await github.gist(gistId));

	const repo = await repository(name).catch(error => {
		if (error.status === 404) return undefined;

		throw error;
	});

	if (repo === undefined || optsOut(repo)) return undefined;

	const formats =
		recorded?.pushed !== undefined && recorded.pushed === repo.pushed_at
			? headFormatsOf(recorded)
			: await readHeadFormats(name, read, { curseforge: readsCurseForgeOf(repo, { asked }) });

	const found = mrpackRelease(await releases(name));

	const mrpack =
		found &&
		(await mrpackOf(name, found.asset, recorded, scratch, {
			tag: found.release.tag_name,
			asset: found.asset.id,
			url: found.asset.browser_download_url,
		}));

	if (mrpack) formats.mrpack = mrpack;

	if (Object.keys(formats).length === 0) return undefined;

	await describeAll(formats, modrinth, curseforge);

	return {
		repo: repo.full_name ?? name,
		host: 'github',
		description: repo.description ?? undefined,
		stars: repo.stargazers_count,
		pushed: repo.pushed_at,
		formats,
	};
};

/** A pack line naming a gist, as `ender export --gist` publishes a pack: `gist:<id>`. */
export const GIST_LINE = /^gist:([\da-f]+)$/i;

/** How ender export --gist describes the gist it publishes, before the pack's name. */
const ENDER_DESCRIPTION = /^ender pack: /;

/** Whether a gist keeps an ender pack, from its files' names alone, as a list of a user's gists gives them. */
export const holdsEnderPack = gist => Object.hasOwn(gist.files ?? {}, ENDER_PACK);

/**
 * A gist's ender pack as the index keeps it, or undefined when the gist holds none. A gist has no star count GitHub
 * will tell, so it has none here.
 */
export const gistPack = async (body, { read = url => fetchSteady(url).then(response => response.text()) } = {}) => {
	const file = body.files?.[ENDER_PACK];

	if (!file) return undefined;

	const pack = parseEnderPack(file.truncated ? await read(file.raw_url) : file.content);
	const description = (body.description ?? '').replace(ENDER_DESCRIPTION, '');

	return {
		repo: `${body.owner?.login ?? 'anonymous'}/${body.id}`,
		host: 'gist',
		description: description && description !== pack.name ? description : undefined,
		pushed: body.updated_at,
		formats: { ender: pack },
	};
};

/**
 * Where a pack's page is kept: a repository's by its name, a gist's under gist/ and a Modrinth modpack's under
 * modrinth.com/ beside them, a dotted directory no GitHub owner can have.
 */
const PAGE_DIRECTORIES = { gist: 'gist/', modrinth: 'modrinth.com/' };

export const packPage = pack => `${PAGE_DIRECTORIES[pack.host] ?? ''}${pack.repo}`;

const RELEASE = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\//;

/** The GitHub repository a pack's mod comes from by name: the release its jar downloads from, or its spec. */
const namedRepository = mod => mod.url?.match(RELEASE)?.[1] ?? mod.spec?.match(/^(?:gh|github):(.+)$/)?.[1];

const PROJECT_SPEC = /^(mr|modrinth|cf|curseforge):([^@\s]+)/;

/** The Modrinth or CurseForge project a spec names, as `{ modrinth }` or `{ curseforge }`; nothing for any other spec. */
const namedProject = spec => {
	const [, host, id] = spec?.match(PROJECT_SPEC) ?? [];

	if (!host) return {};

	return host.startsWith('c') ? { curseforge: id } : { modrinth: id };
};

/** The Modrinth project a pack's mod is: as its pack names it, by the link it downloads from, or by its spec. */
const modrinthOf = mod => mod.modrinth ?? mod.url?.match(MODRINTH_FILE)?.[1] ?? namedProject(mod.spec).modrinth;

const keyOfLine = line => (line.includes(':') ? line : `github:${line}`);

const LINE_URLS = { codeberg: 'https://codeberg.org/', gitlab: 'https://gitlab.com/' };

const urlOfLine = line => {
	const [host, name] = line.includes(':') ? line.split(':') : ['github', line];

	return `${LINE_URLS[host] ?? 'https://github.com/'}${name}`;
};

/**
 * Which indexed repository a pack's mod is: the one whose release a link downloads from, the one a spec names, the
 * one whose jar has that file's very name, read by the crawl, or last, the source a Modrinth project links.
 */
const matcher = (entries, records, modrinthIds) => {
	const keys = new Set(entries.map(entry => `${entry.host ?? 'github'}:${entry.repo}`));
	const byFile = new Map();

	for (const record of records)
		for (const release of record.releases)
			for (const asset of release.assets) byFile.set(asset.name, `${record.host}:${record.repo}`);

	return mod => {
		const named = namedRepository(mod);
		const project = modrinthOf(mod);
		const linked = project && modrinthIds[project];
		const key = named ? `github:${named}` : (byFile.get(mod.file) ?? (linked ? keyOfLine(linked) : undefined));

		return key && keys.has(key) ? key : undefined;
	};
};

/**
 * Where a mod the index has not got comes from, as far as anyone says: its source (a release it downloads from, a spec
 * naming a repository, or the source its Modrinth project links), where its jar is (Modrinth, CurseForge, another
 * link, or nowhere to be found), and the Modrinth or CurseForge project it is.
 */
export const whereFrom = (mod, modrinthIds = {}) => {
	const project = modrinthOf(mod);
	const curseforge = mod.curseforge ?? namedProject(mod.spec).curseforge;
	const released = namedRepository(mod);
	const source =
		(released && `https://github.com/${released}`) ??
		mod.source ??
		(project && modrinthIds[project] ? urlOfLine(modrinthIds[project]) : undefined) ??
		(mod.spec?.startsWith('cb:') ? urlOfLine(`codeberg:${mod.spec.slice(3)}`) : undefined) ??
		(mod.spec?.startsWith('gl:') ? urlOfLine(`gitlab:${mod.spec.slice(3)}`) : undefined);
	let jar = 'none';

	if (project) jar = 'modrinth';
	else if (curseforge) jar = 'curseforge';
	else if (mod.url || released) jar = 'link';

	return {
		...(source ? { source } : {}),
		jar,
		...(project ? { modrinth: mod.slug ?? project } : {}),
		...(curseforge ? { curseforge } : {}),
	};
};

/** What a pack's page shows of a mod Modrinth does not have, from what CurseForge said of it to the crawl. */
const shownFromCurseforge = mod =>
	modrinthOf(mod) ? {} : { ...(mod.summary ? { summary: mod.summary } : {}), ...(mod.icon ? { icon: mod.icon } : {}) };

/** A resource or shader pack an ender pack lists, as whereFrom reads a pack's mod. */
const assetAsMod = entry => (entry.source === 'url' ? { url: entry.url } : { [entry.source]: entry.id });

/**
 * The GitHub repositories packs download a mod's jar from by its release, or name by a spec: each has releases holding
 * a mod, as a pack installing from it shows, whether or not a search would find it.
 */
export const releasedByPacks = packs =>
	[
		...new Set(
			packs.flatMap(pack =>
				Object.values(pack.formats ?? {}).flatMap(format =>
					(format.mods ?? []).map(mod => namedRepository(typeof mod === 'string' ? { spec: mod } : mod)),
				),
			),
		),
	].filter(Boolean);

/** The repositories packs use that the index has not read, by how many packs use each: the crawl reads these first. */
export const packDemand = (packs, modrinthIds = {}) => {
	const demand = new Map();

	for (const pack of packs) {
		const lines = new Set();

		for (const format of Object.values(pack.formats ?? {}))
			for (const mod of format.mods ?? []) {
				if (typeof mod !== 'object') continue;

				const project = modrinthOf(mod);
				const line =
					mod.url?.match(RELEASE)?.[1] ?? (project && modrinthIds[project]) ?? (mod.source && lineOf(mod.source));

				if (line) lines.add(line);
			}

		for (const line of lines) demand.set(line, (demand.get(line) ?? 0) + 1);
	}

	return demand;
};

const INSTALL = {
	ender: pack => `ender import ${pack.host === 'gist' ? `gist:${pack.repo.split('/').at(-1)}` : `gh:${pack.repo}`}`,
	packwiz: pack => `ender import gh:${pack.repo}`,
	'curseforge-instance': pack => `ender import gh:${pack.repo}`,
	curseforge: pack => `ender import gh:${pack.repo}`,
	mrpack: (pack, format) => `ender import ${format.url}`,
};

/**
 * A pack has no picture of its own: four of its mods stand for it, those with an icon first, since the rest show their
 * owner's picture and a pack of one author's mods would show it four times.
 */
const facesOf = entries =>
	[...entries.filter(entry => entry.icon), ...entries.filter(entry => !entry.icon)]
		.slice(0, 4)
		.map(({ host, repo, icon }) => ({ host, repo, ...(icon ? { icon } : {}) }));

/**
 * The pack listing, and each pack's page: each pack repository once, by the format its mods are best told in, with
 * each mod the index has, and for the rest, where its source and its jar are. A pack is said to take mods from
 * Modrinth or CurseForge, and to name some with no jar to be found, by counts the listing carries. A Modrinth modpack
 * whose source is a pack repository the index lists is that pack, shown from its source.
 */
export const buildPacks = (packs, entries, records, modrinthIds = {}) => {
	const match = matcher(entries, records, modrinthIds);
	const byKey = new Map(entries.map(entry => [`${entry.host ?? 'github'}:${entry.repo}`, entry]));
	const fromSource = new Set(packs.filter(pack => pack.host === 'github').map(pack => pack.repo.toLowerCase()));

	return packs
		.filter(pack => pack.host !== 'modrinth' || !fromSource.has(pack.source?.toLowerCase()))
		.map(pack => {
			const [kind, format] =
				['ender', 'packwiz', 'mrpack', 'curseforge-instance', 'curseforge']
					.map(name => [name, pack.formats[name]])
					.find(([, found]) => found) ?? [];

			if (!format) return undefined;

			const listed = format.mods.map(mod => (typeof mod === 'string' ? { spec: mod } : mod));
			const offered = mod =>
				mod.optional
					? {
							optional: true,
							...(mod.description ? { description: mod.description } : {}),
							...(mod.default || mod.chosen ? { default: true } : {}),
						}
					: {};
			const mods = listed
				.filter(mod => !mod.kind)
				.map(mod => {
					const key = match(mod);
					const name = mod.title ?? mod.name ?? mod.spec ?? mod.file;

					return key
						? { name, key, ...offered(mod) }
						: {
								name,
								...(mod.file ? { file: mod.file } : {}),
								...whereFrom(mod, modrinthIds),
								...shownFromCurseforge(mod),
								...offered(mod),
							};
				});
			// Resource and shader packs: an ender pack's own lists, and the ones a packwiz pack or an mrpack lists among its files
			const extras = [
				...listed
					.filter(mod => mod.kind)
					.map(mod => ({
						kind: mod.kind,
						name: mod.title ?? mod.name ?? mod.file,
						...whereFrom(mod, modrinthIds),
						...shownFromCurseforge(mod),
						...offered(mod),
					})),
				...['resourcepacks', 'shaderpacks'].flatMap(kind =>
					(format[kind] ?? []).map(entry => ({
						kind,
						name: entry.id ?? entry.url,
						...whereFrom(assetAsMod(entry), modrinthIds),
						...offered(entry),
					})),
				),
			];
			const others = mods.filter(mod => !mod.key);
			const matched = [...new Set(mods.map(mod => mod.key).filter(Boolean))];

			return {
				repo: pack.repo,
				host: pack.host,
				name: format.name ?? pack.repo.split('/').at(-1),
				description: pack.description,
				stars: pack.stars,
				...(pack.downloads === undefined ? {} : { downloads: pack.downloads }),
				...(pack.picture ? { picture: pack.picture } : {}),
				...(pack.source ? { source: pack.source } : {}),
				pushed: pack.pushed,
				formats: Object.keys(pack.formats),
				minecraft: format.minecraft,
				loader: format.loader,
				...(format.version ? { version: format.version } : {}),
				...(format.author ? { author: format.author } : {}),
				...(format.loaderVersion ? { loaderVersion: format.loaderVersion } : {}),
				...(format.memory ? { memory: format.memory } : {}),
				...(format.servers?.length > 0 ? { servers: format.servers } : {}),
				...(extras.length > 0 ? { extras } : {}),
				count: mods.length,
				matched,
				faces: facesOf(matched.map(key => byKey.get(key))),
				fromModrinth: others.filter(mod => mod.jar === 'modrinth').length,
				fromCurseforge: others.filter(mod => mod.jar === 'curseforge').length,
				unsourced: others.filter(mod => !mod.source).length,
				missing: others.filter(mod => mod.jar === 'none').length,
				install: INSTALL[kind](pack, format),
				mods,
			};
		})
		.filter(Boolean)
		.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || a.repo.localeCompare(b.repo));
};
