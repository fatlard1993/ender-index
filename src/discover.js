import { join } from 'node:path';

import {
	DATA,
	readJson,
	readLines,
	readPacks,
	readRenames,
	readRepos,
	renamedLine,
	repositoryKey,
	uniqueRepositories,
} from './crawl';
import * as codeberg from './codeberg';
import { RateLimited } from './fetch';
import { DONATIONS, donationsByMod, modKey } from './funding';
import { gistsOf, graphql, searchCode, searchRepositories } from './github';
import * as gitlab from './gitlab';
import { MODRINTH_VERSIONS, modrinthSources, renamedSources } from './modrinth';
import {
	MODRINTH_PACKS,
	MODRINTH_PACK_DOWNLOADS,
	PACK_TOPICS,
	holdsEnderPack,
	modrinthPackLines,
	releasedByPacks,
} from './packs';

/** Where each loader keeps its metadata in a source tree. Finding one is how a repository says it is a mod. */
export const MANIFESTS = [
	'filename:fabric.mod.json path:src/main/resources',
	'filename:quilt.mod.json path:src/main/resources',
	'filename:mods.toml path:META-INF',
	'filename:neoforge.mods.toml path:META-INF',
];

export const TOPICS = ['minecraft-mod', 'fabric-mod', 'fabricmc', 'forge-mod', 'neoforge', 'neoforge-mod', 'quilt-mod'];

/** The most results code search answers for one query, however many match it. */
export const RESULT_CAP = 1000;

/** The file size bands each manifest is searched in before any is split; the last has no upper end. */
const START_SIZES = [
	[0, 499],
	[500, 999],
	[1000, 1499],
	[1500, 2499],
	[2500, null],
];

/** Where the search stopped, and the bands it searches in, each split until it matches no more than RESULT_CAP. */
export const SLICES = 'discovery-slices.json';

/** A night's share of the job for the manifest search; the bands it does not reach are searched the nights after. */
const MINUTES = 25;

/** Code search allows ten requests a minute. */
const PAUSE = 6500;

const NOT_A_MOD_PATH = /(^|\/)(test|tests|fixtures?|examples?|samples?)\//i;

export const reposFrom = items =>
	items.filter(item => !NOT_A_MOD_PATH.test(item.path)).map(item => item.repository.full_name);

/** Code search also limits requests per minute; a reset that close is waited out rather than ending the search. */
const WAIT_AT_MOST = 2 * 60 * 1000;

const searchWaiting = async (query, page) => {
	for (;;) {
		try {
			return await searchCode(query, page);
		} catch (error) {
			const wait = error instanceof RateLimited ? error.resetAt - Date.now() + 1000 : Infinity;

			if (wait > WAIT_AT_MOST) throw error;

			console.log(`Waiting ${Math.ceil(wait / 1000)}s for the search rate limit`);

			await Bun.sleep(Math.max(wait, 0));
		}
	}
};

/**
 * How a pack at a repository's root is found: its ender pack, or packwiz's pack.toml, which names packwiz. Each is
 * searched in size bands as the manifests are, since packwiz's matches past what one query answers.
 */
export const PACK_FILES = ['filename:ender.pack.json path:/', 'filename:pack.toml packwiz path:/'];

/** The size bands each pack file is searched in before any is split: most pack.toml files are under 300 bytes. */
export const packSlices = () =>
	PACK_FILES.flatMap(manifest => [
		{ manifest, from: 0, to: 299 },
		{ manifest, from: 300, to: null },
	]);

/** Repository search allows thirty requests a minute. */
const REPOSITORY_PAUSE = 2100;

/** The repositories whose found file is at their root, which is where a pack is read from. */
export const packsFrom = items => items.filter(item => !item.path.includes('/')).map(item => item.repository.full_name);

/**
 * The repositories that call themselves a modpack, as a CurseForge pack is found: code search passes over a file past
 * 384 KB, as a pack's minecraftinstance.json of a few hundred mods is, so its file cannot be searched for. A star from
 * someone keeps out most of the packs kept for one player's own game.
 */
export const NAMED_PACKS = 'modpack in:name,description stars:>=1';

/** The CurseForge files a repository that calls itself a modpack is listed for, at its root. */
export const CURSEFORGE_FILES = ['minecraftinstance.json', 'manifest.json'];

/** The first day a repository can have been made on GitHub, where the search by when they were made starts. */
const FIRST_DAY = '2008-01-01';

const DAY = 24 * 60 * 60 * 1000;

const dayOf = time => new Date(time).toISOString().slice(0, 10);

/**
 * Where the search for repositories that call themselves a modpack stands: the day its sweep started, the spans of days
 * made it has still to search, and, for every sweep after the first, the day a repository must have been pushed to
 * since to be searched for again.
 */
export const NAMED_PACKS_STATE = 'named-packs.json';

/** A sweep over every day a repository can have been made, searching only those pushed to since `pushed` if given. */
export const namedSweep = (today, pushed) => ({
	started: dayOf(today),
	...(pushed ? { pushed } : {}),
	spans: [[FIRST_DAY, dayOf(today)]],
});

/**
 * Search the spans of days the sweep has left, until the deadline, `check` given each span's repositories as it is
 * searched in full, so what it finds is kept however far the sweep gets. A span matching more than search answers is
 * split in two at its middle day. The first sweep takes every repository NAMED_PACKS matches, over as many nights as
 * it needs; once one ends, the next takes those pushed to since the day before it started, a few minutes' worth.
 */
export const searchNamedPacks = async ({
	state,
	check,
	deadline,
	search = searchRepositories,
	today = Date.now(),
	sleep = Bun.sleep,
	log = console.log,
}) => {
	const sweep = state.spans.length > 0 ? state : namedSweep(today, dayOf(Date.parse(state.started) - DAY));
	const spans = [...sweep.spans];
	const pushed = sweep.pushed ? ` pushed:>=${sweep.pushed}` : '';
	const found = [];

	try {
		while (spans.length > 0 && Date.now() < deadline) {
			const [from, to] = spans[0];
			const query = `${NAMED_PACKS}${pushed} created:${from}..${to}`;
			const { items = [], total_count: total } = await search(query, 1);

			await sleep(REPOSITORY_PAUSE);

			if (total > RESULT_CAP && from < to) {
				const middle = dayOf((Date.parse(from) + Date.parse(to)) / 2);

				spans.splice(0, 1, [from, middle], [dayOf(Date.parse(middle) + DAY), to]);

				continue;
			}

			const names = items.map(repo => repo.full_name);

			for (let page = 2; (page - 1) * 100 < Math.min(total, RESULT_CAP); ++page) {
				for (const repo of (await search(query, page)).items ?? []) names.push(repo.full_name);

				await sleep(REPOSITORY_PAUSE);
			}

			found.push(...(await check(names)));
			spans.shift();
		}
	} catch (error) {
		if (!(error instanceof RateLimited)) throw error;

		log(`Stopped searching for repositories that call themselves a modpack at the rate limit; ${error.message}`);
	}

	log(
		spans.length > 0
			? `Repositories that call themselves a modpack :: ${spans.length} spans of days left for the next discovery`
			: `Repositories that call themselves a modpack :: searched${pushed ? ` those pushed to since ${sweep.pushed}` : ' in full'}`,
	);

	return { state: { ...sweep, spans }, found };
};

/** Repositories whose root is listed in one GraphQL query: each costs little, as only its root's names are asked for. */
const ROOTS_BATCH = 50;

/** What one query asks of a repository: the names at the root of its default branch. */
const ROOT = 'nameWithOwner object(expression: "HEAD:") { ... on Tree { entries { name } } }';

/**
 * Those of these repositories with a CurseForge file at the root of their default branch, by their names as GitHub has
 * them. A batch GitHub will not answer, as one holding a repository it has blocked, is asked again in halves, so only
 * the one it refuses is passed over, said by name; only its rate limit stops the rest.
 */
export const withCurseForgeFiles = async (names, { ask = graphql, log = console.log } = {}) => {
	const found = [];
	const batches = [];

	for (let start = 0; start < names.length; start += ROOTS_BATCH) batches.push(names.slice(start, start + ROOTS_BATCH));

	while (batches.length > 0) {
		const batch = batches.shift();
		const aliased = batch.map((name, at) => {
			const [owner, repository] = name.split('/');

			return `r${at}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repository)}) { ${ROOT} }`;
		});
		let data;

		try {
			data = await ask(`query { ${aliased.join(' ')} }`);
		} catch (error) {
			if (error instanceof RateLimited) throw error;

			if (batch.length === 1) log(`Passed over ${batch[0]} :: ${error.message}`);
			else batches.unshift(batch.slice(0, batch.length / 2), batch.slice(batch.length / 2));

			continue;
		}

		for (let at = 0; at < batch.length; ++at) {
			const repo = data[`r${at}`];

			if (repo?.object?.entries?.some(entry => CURSEFORGE_FILES.includes(entry.name))) found.push(repo.nameWithOwner);
		}
	}

	return found;
};

const sorted = lines => uniqueRepositories(lines).sort((a, b) => a.localeCompare(b));

/** A list of repositories, its header comment kept. */
const writeList = async (file, lines, header) => {
	const kept = (
		await Bun.file(join(DATA, file))
			.text()
			.catch(() => header)
	)
		.split('\n')
		.filter(line => line.startsWith('#'));

	await Bun.write(join(DATA, file), `${[...(kept.length > 0 ? kept : [header]), ...lines].join('\n')}\n`);
};

/** Pack repositories found on GitHub: by a pack file at their root, or by the topics .mrpack repositories go by. */
const findPacks = async deadline => {
	const { found } = await searchSlices({
		state: { next: 0, slices: packSlices() },
		search: searchWaiting,
		deadline,
		pick: packsFrom,
		log: line => line.startsWith('Searched') || console.log(line),
	});

	try {
		for (const topic of PACK_TOPICS) {
			for (let page = 1; page <= 10; ++page) {
				const { items = [], total_count: total } = await searchRepositories(`topic:${topic}`, page);

				for (const repo of items) found.add(repo.full_name);

				await Bun.sleep(REPOSITORY_PAUSE);

				if (page * 100 >= Math.min(total, 1000)) break;
			}
		}
	} catch (error) {
		if (!(error instanceof RateLimited)) throw error;

		console.log(`Stopped searching for packs at the rate limit; ${error.message}. Keeping the ${found.size} found.`);
	}

	return found;
};

/** Who publishes the ender packs the index lists, in a gist or a repository: those likeliest to publish another. */
export const enderOwners = packs => [
	...new Set(packs.filter(pack => Object.hasOwn(pack.formats ?? {}, 'ender')).map(pack => pack.repo.split('/')[0])),
];

/**
 * Each gist these owners keep an ender pack in, as its packs.txt line. GitHub offers no search across gists, so a gist
 * pack is found by who owns it, and someone's first is listed by an issue. An owner GitHub no longer has is passed over.
 */
export const findGists = async (owners, { list = gistsOf, log = console.log } = {}) => {
	const found = [];

	try {
		for (const owner of owners) {
			const gists = await list(owner).catch(error => {
				if (error.status === 404) return [];

				throw error;
			});

			found.push(...gists.filter(holdsEnderPack).map(gist => `gist:${gist.id.toLowerCase()}`));
		}
	} catch (error) {
		if (!(error instanceof RateLimited)) throw error;

		log(`Stopped listing gists at the rate limit; ${error.message}. Keeping the ${found.length} found.`);
	}

	return found;
};

export const startingSlices = () => ({
	next: 0,
	slices: MANIFESTS.flatMap(manifest => START_SIZES.map(([from, to]) => ({ manifest, from, to }))),
});

export const sliceQuery = ({ manifest, from, to }) => {
	if (to === null) return `${manifest} size:>=${from}`;

	return `${manifest} size:${from === to ? from : `${from}..${to}`}`;
};

/** A band split in two at its middle, or one with no upper end at twice its start. */
const halves = slice => {
	const middle = slice.to === null ? slice.from * 2 || 1 : Math.floor((slice.from + slice.to) / 2);

	return [
		{ ...slice, to: middle - (slice.to === null ? 1 : 0) },
		{ ...slice, from: middle + (slice.to === null ? 0 : 1) },
	];
};

/**
 * Search the bands from where the last night stopped, until the deadline or once round them all. A band matching more
 * than code search answers is split in two and its first half searched in its place, so over the nights every band
 * comes to hold no more than RESULT_CAP, and every file is answered for.
 */
export const searchSlices = async ({
	state,
	search,
	deadline,
	pick = reposFrom,
	sleep = Bun.sleep,
	log = console.log,
}) => {
	const slices = [...state.slices];
	const found = new Set();
	let next = state.next % slices.length;
	let searched = 0;

	const ask = async (slice, page) => {
		const { items = [], total_count: total } = await search(sliceQuery(slice), page);

		for (const repo of pick(items)) found.add(repo);

		await sleep(PAUSE);

		return total;
	};

	try {
		while (Date.now() < deadline && searched < slices.length) {
			const slice = slices[next];
			const total = await ask(slice, 1);

			if (total > RESULT_CAP && (slice.to === null || slice.from < slice.to)) {
				slices.splice(next, 1, ...halves(slice));

				continue;
			}

			for (let page = 2; (page - 1) * 100 < Math.min(total, RESULT_CAP); ++page) await ask(slice, page);

			log(`${sliceQuery(slice)} :: ${total} files, ${found.size} repositories so far`);
			next = (next + 1) % slices.length;
			++searched;
		}
	} catch (error) {
		if (!(error instanceof RateLimited)) throw error;

		log(`Stopped searching at the rate limit; ${error.message}`);
	}

	log(`Searched ${searched} of ${slices.length} size bands; the next night starts at band ${next + 1}`);

	return { state: { next, slices }, found };
};

/**
 * The minutes discovery has: the crawl's discover step stops at forty, and a step stopped there writes nothing, so a
 * phase that would not fit in what is left waits for the next night instead. Reading every Modrinth mod's source link
 * takes half an hour more, and is a step of its own (`--modrinth`).
 */
const DISCOVERY_MINUTES = 37;

/** What searching GitHub for pack repositories takes, after the topics. */
const PACKS_MINUTES = 8;

/** Of that, what searching for repositories that call themselves a modpack may take, a span of days on from it at most. */
const NAMED_PACKS_MINUTES = 3;

/**
 * Search each host without code search by topic, until the deadline. A host that rate-limits the search is left for the
 * next night after its first refusal: each further topic would wait out the same limit again.
 */
export const searchTopics = async ({ hosts, topics, found, deadline, log = console.log }) => {
	for (const [host, adapter] of Object.entries(hosts)) {
		for (const topic of topics) {
			if (Date.now() >= deadline) {
				log(`${host} topics :: out of time from ${topic} on; they wait for the next discovery`);

				break;
			}

			try {
				for (const name of await adapter.withTopic(topic)) found.add(`${host}:${name}`);
			} catch (error) {
				log(`${host} topic ${topic} :: ${error.message}`);

				if (error instanceof RateLimited) {
					log(`${host} topics :: left for the next discovery, as ${host} is refusing`);

					break;
				}
			}
		}

		log(`${host} topics :: ${found.size} repositories so far`);
	}

	return found;
};

export const discover = async () => {
	const slicesPath = join(DATA, SLICES);
	const started = Date.now();
	const existing = await readRepos();
	const packRecords = await readPacks();
	const released = releasedByPacks(packRecords);
	const keepFound = async found => {
		const merged = sorted([...existing, ...found, ...released]);

		await writeList('repos.txt', merged, '# Mod repositories found on their hosts');

		return merged;
	};

	console.log(
		`Searching code for mod metadata for up to ${MINUTES} minutes, at ten requests a minute, from where the last discovery stopped`,
	);

	const { found, state } = await searchSlices({
		state: await readJson(slicesPath, startingSlices()),
		search: searchWaiting,
		deadline: Date.now() + MINUTES * 60_000,
	});

	await Bun.write(slicesPath, `${JSON.stringify(state, null, '\t')}\n`);
	// Kept now: the search has moved on past what it found, so a step stopped later would lose it for a whole round
	await keepFound(found);

	// Codeberg and GitLab offer no code search across repositories, so there a topic is the sign; ending with time left to
	// search for packs
	await searchTopics({
		hosts: { codeberg, gitlab },
		topics: TOPICS,
		found,
		deadline: started + (DISCOVERY_MINUTES - PACKS_MINUTES) * 60_000,
	});

	const merged = await keepFound(found);

	console.log(`Packs download release jars from ${released.length} GitHub repositories, each listed with those found`);

	console.log('Searching GitHub for pack repositories');

	const known = await readLines('packs.txt');
	const listed = new Set(known.map(repositoryKey));
	const named = await searchNamedPacks({
		state: await readJson(join(DATA, NAMED_PACKS_STATE), namedSweep(Date.now())),
		check: names => withCurseForgeFiles(names.filter(name => !listed.has(repositoryKey(name)))),
		deadline: Date.now() + NAMED_PACKS_MINUTES * 60_000,
	});

	await Bun.write(join(DATA, NAMED_PACKS_STATE), `${JSON.stringify(named.state, null, '\t')}\n`);
	console.log(`${named.found.length} repositories that call themselves a modpack keep a CurseForge pack at their root`);

	const owners = enderOwners(packRecords);
	const gists = await findGists(owners);

	console.log(`${gists.length} gists keep an ender pack, among those of the ${owners.length} who publish one listed`);

	const packs = sorted([
		...known,
		...(await findPacks(started + DISCOVERY_MINUTES * 60_000)),
		...named.found,
		...gists,
	]);

	await writeList('packs.txt', packs, '# Pack repositories found on their hosts');
	console.log(`${packs.length} pack repositories found on their hosts`);

	console.log(`${merged.length - existing.length} new repositories; ${merged.length} found on their hosts`);

	return 0;
};

/**
 * Every Modrinth mod's and modpack's source link, read apart from discovery as it takes half an hour: kept apart from
 * what was found on the hosts themselves, which repos.txt and packs.txt hold.
 */
export const modrinthStep = async () => {
	const merged = await readRepos();
	const packs = await readLines('packs.txt');

	// Most Modrinth projects link their source. Those on a host the index crawls are kept apart from what was found on
	// the hosts themselves, which comes first; a mod's slug and id are kept with its source, so a mod needed but not
	// indexed can be pointed at its source, and a pack's Modrinth mods matched to the index.
	try {
		console.log('Reading the source links of every Modrinth mod and modpack; this takes about half an hour');

		const renames = await readRenames();
		const renamed = line => renamedLine(renames, line);
		const mods = renamedSources(await modrinthSources(), renamed);
		const modpacks = renamedSources(await modrinthSources({ type: 'modpack' }), renamed);
		const own = new Set(merged.map(repositoryKey));
		const ownPacks = new Set(packs.map(repositoryKey));
		const asJson = map =>
			`${JSON.stringify(Object.fromEntries([...map].sort(([a], [b]) => a.localeCompare(b))), null, '\t')}\n`;

		await Bun.write(join(DATA, 'sources.json'), asJson(mods.sources));
		await Bun.write(join(DATA, 'modrinth-ids.json'), asJson(mods.ids));
		await Bun.write(join(DATA, DONATIONS), asJson(donationsByMod(mods.donations)));
		await Bun.write(
			join(DATA, MODRINTH_VERSIONS),
			asJson(new Map([...mods.published].map(([line, release]) => [modKey(line), release]))),
		);
		await writeList(
			'modrinth-repos.txt',
			sorted([...mods.sources.values()].filter(line => !own.has(repositoryKey(line)))),
			"# Known only from a Modrinth project's source link; crawled after every repository found on its host.",
		);
		await writeList(
			'modrinth-packs.txt',
			sorted([...modpacks.sources.values()].filter(line => !ownPacks.has(repositoryKey(line)))),
			"# Packs known only from a Modrinth modpack's source link; crawled after every pack found on its host.",
		);
		const listedModpacks = sorted(modrinthPackLines(modpacks.listed));

		await writeList(
			MODRINTH_PACKS,
			listedModpacks,
			`# Modrinth modpacks downloaded ${MODRINTH_PACK_DOWNLOADS} times or more, listed from Modrinth itself; crawled last.`,
		);
		console.log(
			`Modrinth :: ${mods.sources.size} mods and ${modpacks.sources.size} modpacks link a source the index crawls; ${listedModpacks.length} modpacks are listed from Modrinth`,
		);
	} catch (error) {
		console.error(`Modrinth sources :: ${error.message}; discovery went on without them`);
	}

	return 0;
};

if (import.meta.main) process.exit(process.argv.includes('--modrinth') ? await modrinthStep() : await discover());
