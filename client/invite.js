import { CURSEFORGE_MANIFEST, curseforgeManifest, isCurseforgeManifest } from 'ender-launcher/curseforgeManifest';
import { ENDER_PACK, parseEnderPack } from 'ender-launcher/enderPack';
import { packSpecOf } from 'ender-launcher/packSpec';
import { providerOf } from 'ender-launcher/rank';

import { collectionKey } from './search';

/** The pack an invite's address names, as the one spec ender takes for it, or undefined for anything else. */
export const invitedSpec = search => packSpecOf(new URLSearchParams(search).get('pack') ?? undefined);

/** Why the page cannot list a pack's mods, in words for someone who has never heard of ender. */
export class Unread extends Error {}

const API = 'https://api.github.com';

const RAW = 'https://raw.githubusercontent.com';

/** Where GitHub keeps a gist's files whole, when its API answers with them cut short. */
const GIST_FILES = 'https://gist.githubusercontent.com/';

const refused = (status, what) =>
	status === 403 || status === 429
		? new Unread(
				`GitHub would not answer this browser for ${what} just now, as it answers each only so many times an hour. Try this page again in a while.`,
			)
		: new Unread(`GitHub answered ${status} when this page asked it for ${what}.`);

const offeredOf = item =>
	item.optional
		? {
				optional: true,
				...(item.description ? { description: item.description } : {}),
				...(item.chosen || item.default ? { default: true } : {}),
			}
		: {};

const SOURCES = {
	gh: 'github',
	github: 'github',
	cb: 'codeberg',
	codeberg: 'codeberg',
	gl: 'gitlab',
	gitlab: 'gitlab',
	mr: 'modrinth',
	modrinth: 'modrinth',
	cf: 'curseforge',
	curseforge: 'curseforge',
};

const REPOSITORY_PAGES = {
	github: 'https://github.com',
	codeberg: 'https://codeberg.org',
	gitlab: 'https://gitlab.com',
};

/** A spec as `ender add` reads it, to where it is published: a host and an id, a link, or a mod id for the index. */
const placeOf = spec => {
	if (/^https:\/\/\S+$/.test(spec)) return { source: 'url', url: spec };

	const [, prefix, rest] = spec.match(/^(?:([a-z]+):)?(.+)$/) ?? [];
	const id = rest?.replace(/@[^@/]*$/, '');
	const bare = id?.includes('/') ? 'github' : 'index';
	const source = prefix === undefined ? bare : SOURCES[prefix];

	return source && id ? { source, id } : undefined;
};

/**
 * One mod or resource pack a pack names, as the invite lists it: the index's entry for it where the index has it (a
 * bare mod id by the repository ender would take it from), else where it is published.
 */
export const rowOf = (place, offered, byKey, listing) => {
	const indexed =
		place?.source === 'index'
			? providerOf(place.id, listing)
			: byKey.get(`${place?.source}:${place?.id}`.toLowerCase());

	if (indexed) return { name: indexed.repo.split('/').at(-1), indexed, ...offered };
	if (place?.source === 'url') {
		return {
			name: decodeURIComponent(new URL(place.url).pathname.split('/').at(-1) || place.url),
			url: place.url,
			...offered,
		};
	}
	if (place?.source === 'modrinth') return { name: place.id, modrinth: place.id, ...offered };
	if (place?.source === 'curseforge') return { name: place.id, curseforge: place.id, ...offered };
	if (REPOSITORY_PAGES[place?.source]) {
		return { name: place.id.split('/').at(-1), url: `${REPOSITORY_PAGES[place.source]}/${place.id}`, ...offered };
	}

	return { name: place?.id ?? 'a mod', unplaced: true, ...offered };
};

const keyed = listing => new Map(listing.map(entry => [collectionKey(entry).toLowerCase(), entry]));

/** An ender pack as the invite shows it: what it plays on, and each mod and resource or shader pack it names. */
const fromEnderPack = (pack, listing) => {
	const byKey = keyed(listing);

	return {
		format: 'ender',
		...(pack.name ? { name: pack.name } : {}),
		...(pack.summary ? { summary: pack.summary } : {}),
		...(pack.version ? { version: pack.version } : {}),
		...(pack.author ? { author: pack.author } : {}),
		...(pack.memory ? { memory: pack.memory } : {}),
		minecraft: pack.minecraft,
		loader: pack.loader,
		...(pack.loaderVersion ? { loaderVersion: pack.loaderVersion } : {}),
		mods: pack.mods.map(item => rowOf(placeOf(item.spec), offeredOf(item), byKey, listing)),
		extras: ['resourcepacks', 'shaderpacks'].flatMap(kind =>
			(pack[kind] ?? []).map(entry => ({ ...rowOf(entry, offeredOf(entry), byKey, listing), kind })),
		),
	};
};

/** A CurseForge manifest as the invite shows it: each mod by its CurseForge project, which is all it says of one. */
const fromManifest = manifest => ({
	format: 'curseforge',
	...(manifest.name ? { name: manifest.name } : {}),
	...(manifest.version ? { version: manifest.version } : {}),
	...(manifest.author ? { author: manifest.author } : {}),
	minecraft: manifest.minecraft,
	loader: manifest.loader.type,
	...(manifest.loader.version ? { loaderVersion: manifest.loader.version } : {}),
	mods: manifest.files.map(file => ({
		name: `CurseForge project ${file.project}`,
		curseforge: file.project,
		...offeredOf(file),
	})),
	extras: [],
});

/** A mod as a pack's page on the index lists it, as the invite lists one. */
const fromListedMod = (mod, byKey) => {
	const indexed = mod.key ? byKey.get(mod.key.toLowerCase()) : undefined;
	const offered = offeredOf({ ...mod, chosen: mod.default });

	if (indexed) return { name: mod.name, indexed, ...offered };

	return {
		name: mod.name,
		...(mod.modrinth ? { modrinth: mod.modrinth } : {}),
		...(mod.curseforge ? { curseforge: mod.curseforge } : {}),
		...(mod.source ? { url: mod.source } : {}),
		...(mod.kind ? { kind: mod.kind } : {}),
		...offered,
	};
};

/** A pack as its page on the index has it, read by the crawl in whichever form its repository keeps it. */
const fromIndexPage = (page, listing) => {
	const byKey = keyed(listing);

	return {
		format: 'index',
		name: page.name,
		...(page.description ? { summary: page.description } : {}),
		...(page.version ? { version: page.version } : {}),
		...(page.author ? { author: page.author } : {}),
		...(page.memory ? { memory: page.memory } : {}),
		minecraft: page.minecraft,
		loader: page.loader,
		...(page.loaderVersion ? { loaderVersion: page.loaderVersion } : {}),
		mods: (page.mods ?? []).map(mod => fromListedMod(mod, byKey)),
		extras: (page.extras ?? []).map(mod => fromListedMod(mod, byKey)),
	};
};

/** A pack file's text as the invite shows it, or why it cannot: ender would refuse a file this refuses. */
const packOfText = (text, file, listing) => {
	try {
		const json = JSON.parse(text);

		if (file === CURSEFORGE_MANIFEST || (file !== ENDER_PACK && isCurseforgeManifest(json))) {
			const manifest = curseforgeManifest(text, { file });

			if (manifest) return fromManifest(manifest);
		}

		return fromEnderPack(parseEnderPack(json, { file }), listing);
	} catch (error) {
		throw new Unread(`Its ${file} could not be read: ${error.message}. ender import would refuse it too.`);
	}
};

/** A gist's pack, as ender reads one: its ender.pack.json, or its only JSON file, at its newest revision. */
const readGist = async (id, { ask, listing }) => {
	const response = await ask(`${API}/gists/${id}`, { headers: { accept: 'application/vnd.github+json' } });

	if (response.status === 404) {
		throw new Unread(
			`There is no gist ${id} to read: it was deleted, or the link was cut short. Ask whoever sent it for the link again.`,
		);
	}
	if (!response.ok) throw refused(response.status, `gist ${id}`);

	const files = Object.values((await response.json()).files ?? {});
	const json = files.filter(file => file.filename?.endsWith('.json'));
	const file = files.find(found => found.filename === ENDER_PACK) ?? (json.length === 1 ? json[0] : undefined);

	if (file === undefined) {
		throw new Unread(`Gist ${id} holds no ${ENDER_PACK}, the file ender reads a pack from, so it is not a pack.`);
	}
	if (file.truncated && !String(file.raw_url).startsWith(GIST_FILES)) {
		throw new Unread(`GitHub gave no link to the whole of gist ${id}'s ${file.filename}.`);
	}

	const text = file.truncated ? await (await ask(file.raw_url)).text() : file.content;

	return packOfText(text, file.filename, listing);
};

/** A file at the root of a repository's default branch, or undefined where it has none or GitHub shows it to no one. */
const rootFile = async (repo, file, ask) => {
	const response = await ask(`${RAW}/${repo}/HEAD/${file}`);

	if (response.status === 404) return undefined;
	if (!response.ok) throw refused(response.status, `${repo}'s ${file}`);

	return response.text();
};

/**
 * A repository's pack: its ender.pack.json or CurseForge manifest.json read now, else its page on the index, which has
 * read a packwiz pack or a release's .mrpack, else what it could be that this page cannot read.
 */
const readRepository = async (repo, { ask, listing, listed }) => {
	const ender = await rootFile(repo, ENDER_PACK, ask);

	if (ender !== undefined) return packOfText(ender, ENDER_PACK, listing);

	const manifest = await rootFile(repo, CURSEFORGE_MANIFEST, ask);

	if (manifest !== undefined) {
		const read = (() => {
			try {
				return isCurseforgeManifest(JSON.parse(manifest));
			} catch {
				return false;
			}
		})();

		if (read) return packOfText(manifest, CURSEFORGE_MANIFEST, listing);
	}

	const page = await listed(repo);

	if (page) return fromIndexPage(page, listing);

	throw new Unread(
		`Nothing at the root of ${repo} is a pack this page can read, an ${ENDER_PACK} or a CurseForge ${CURSEFORGE_MANIFEST}, and the index does not list it. It may be private, which ender cannot read either, or keep its pack as packwiz, a CurseForge instance or a release's .mrpack, which ender import reads and this page does not.`,
	);
};

/**
 * The pack an invite names, read where it is kept as ender import would read it, each mod with the index's entry for
 * it where the index has one. `listed` answers the index's page for a repository's pack, or undefined.
 */
export const readInvite = (spec, { ask = fetch, listing = [], listed = async () => undefined } = {}) => {
	const [, kind, name] = spec.match(/^(gist|gh):(.+)$/);

	return kind === 'gist' ? readGist(name, { ask, listing }) : readRepository(name, { ask, listing, listed });
};
