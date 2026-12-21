import { elsewhereCard } from './elsewhere';
import { LOADERS } from './search';

/** Modrinth's search, as its public API answers a browser. */
const SEARCH = 'https://api.modrinth.com/v2/search';

/** The most hits asked for: enough to weave through the index's first pages, few enough to ask for at every pause. */
const HITS = 20;

/**
 * Modrinth's facets for the game version and loader asked for: a quilt instance loads fabric mods, as the index's own
 * fit says.
 */
export const facetsFor = ({ minecraft, loader }) => [
	['project_type:mod'],
	...(minecraft ? [[`versions:${minecraft}`]] : []),
	...(loader ? [loader === 'quilt' ? ['categories:quilt', 'categories:fabric'] : [`categories:${loader}`]] : []),
];

const answers = new Map();

/**
 * The mods Modrinth's search finds for a query, fitting the game version and loader asked for, best first. Each
 * question is asked once for the page's life; one that fails is asked again next time.
 */
export const modrinthHits = (query, fits, { ask = fetch } = {}) => {
	const url = `${SEARCH}?${new URLSearchParams({
		query: query.trim(),
		limit: String(HITS),
		facets: JSON.stringify(facetsFor(fits)),
	})}`;

	if (!answers.has(url)) {
		const answer = Promise.resolve()
			.then(() => ask(url))
			.then(async response => {
				if (!response.ok) throw new Error(`Modrinth answered ${response.status}`);

				return (await response.json()).hits ?? [];
			});

		answer.catch(() => answers.delete(url));
		answers.set(url, answer);
	}

	return answers.get(url);
};

/** How the index names a repository, as repos.txt and modrinth-ids.json write one, for comparing with a listing's. */
const lineKey = line => (line.includes(':') ? line : `github:${line}`).toLowerCase();

/** Every repository in a listing, keyed as lineKey keys modrinth-ids.json's. */
export const listedKeys = entries =>
	new Set(entries.map(entry => `${entry.host ?? 'github'}:${entry.repo}`.toLowerCase()));

/**
 * The hits whose Modrinth project is not a mod the index has: one linking a repository in the index is that mod, which
 * the index shows from its source, filters included, so its Modrinth hit is left out wherever it would fall.
 */
export const notIndexed = (hits, modrinthIds, listed) =>
	hits.filter(hit => !(modrinthIds[hit.project_id] && listed.has(lineKey(modrinthIds[hit.project_id]))));

/**
 * A hit as an entry the index's ranking reads: its slug as its id, its title as its name, and no stars or release to
 * be ordered by among matches as good. Modrinth has already fit it to the loader asked for, and the version range it
 * fits is not known, which the ranking lets in.
 */
export const asEntry = (hit, { loader } = {}) => ({
	host: 'modrinth',
	repo: `modrinth/${hit.slug}`,
	description: hit.description,
	latest: { mods: [{ id: hit.slug, name: hit.title }] },
	targets: [{ loader }],
	modrinthHit: hit,
});

/** A hit as the card for a mod found elsewhere shows it. */
export const modrinthCard = hit =>
	elsewhereCard({
		site: 'Modrinth',
		page: `https://modrinth.com/mod/${encodeURIComponent(hit.slug)}`,
		title: hit.title,
		description: hit.description,
		icon: hit.icon_url,
		downloads: hit.downloads ?? 0,
		author: hit.author,
		loaders: (hit.categories ?? []).filter(category => category in LOADERS).map(category => LOADERS[category]),
		versions: hit.versions,
		spec: `mr:${hit.slug}`,
	});
