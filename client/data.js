import { INDEX, MANIFEST, releasedVersions } from './search';
import { loadJson } from './ui';

let listing;
let versions;
let themes;
let packs;

/**
 * The listing the site's own build put beside its pages, so a visitor to the site is not served it from where the
 * index's data is, which every launcher reads. ender web and a local build have none, and read the index's.
 */
export const LISTING_BESIDE = 'search.json';

const listed = async url => {
	const entries = await loadJson(url);

	if (!Array.isArray(entries)) throw new Error(`${url} is not a listing`);

	return entries;
};

/** The listing from the first of these that answers with one: beside the pages, then where the index's data is. */
export const firstListing = async (read = listed, sources = [LISTING_BESIDE, `${INDEX}/search.json`]) => {
	let failure;

	for (const source of sources) {
		try {
			return await read(source);
		} catch (error) {
			failure = error;
		}
	}

	throw failure;
};

/** The index's listing, fetched once however many pages ask: it is the size of every repository's summary. */
export const loadListing = () => {
	listing ??= firstListing().then(entries => entries.filter(entry => !entry.archived));
	listing.catch(() => (listing = undefined));

	return listing;
};

/** Released Minecraft versions, newest first, or none when Mojang does not answer. */
export const loadVersions = () => {
	versions ??= loadJson(MANIFEST)
		.then(releasedVersions)
		.catch(error => {
			versions = undefined;

			throw error;
		});

	return versions;
};

/** The themes the index's tags came down to, the commonest first, or none when they do not load. */
export const loadThemes = () => {
	themes ??= loadJson(`${INDEX}/tags.json`).catch(() => {
		themes = undefined;

		return [];
	});

	return themes;
};

let modrinthIds;

/** Each Modrinth project id to the repository its source link names, as repos.txt names one; fetched once. */
export const loadModrinthIds = () => {
	modrinthIds ??= loadJson(`${INDEX}/modrinth-ids.json`);
	modrinthIds.catch(() => (modrinthIds = undefined));

	return modrinthIds;
};

/** The packs the index lists, fetched once; none before a crawl has listed any. */
export const loadPacks = () => {
	packs ??= fetch(`${INDEX}/packs.json`).then(async response => {
		if (response.status === 404) return [];
		if (!response.ok) throw new Error(`${INDEX}/packs.json answered ${response.status}`);

		return response.json();
	});
	packs.catch(() => (packs = undefined));

	return packs;
};

/** A pack's page: its listing, and each mod it names with where that mod comes from. */
export const loadPackPage = async (host, repo) => {
	const directory = { gist: 'gist/', modrinth: 'modrinth.com/' }[host] ?? '';
	const response = await fetch(`${INDEX}/pack-pages/${directory}${repo}.json`);

	if (response.status === 404) return undefined;
	if (!response.ok) throw new Error(`${repo}'s page answered ${response.status}`);

	return response.json();
};

let explanations;

/** The authors' explanations of their mods' findings, by mod and then by finding; none before any are given. */
export const loadExplanations = () => {
	explanations ??= fetch(`${INDEX}/explanations.json`, { cache: 'no-cache' }).then(async response => {
		if (response.status === 404) return {};
		if (!response.ok) throw new Error(`${INDEX}/explanations.json answered ${response.status}`);

		return response.json();
	});
	explanations.catch(() => (explanations = undefined));

	return explanations;
};

let shots;

/**
 * The players' shots that were looked over and shown, by the mods they show; none before any are. GitHub serves it to
 * be kept five minutes, which would hide a shot just published from anyone who looked before it was.
 */
export const loadShots = () => {
	shots ??= fetch(`${INDEX}/shots.json`, { cache: 'no-cache' }).then(async response => {
		if (response.status === 404) return {};
		if (!response.ok) throw new Error(`${INDEX}/shots.json answered ${response.status}`);

		return response.json();
	});
	shots.catch(() => (shots = undefined));

	return shots;
};

const jsonOrNone = async name => {
	const response = await fetch(`${INDEX}/${name}`);

	if (response.status === 404) return {};
	if (!response.ok) throw new Error(`${INDEX}/${name} answered ${response.status}`);

	return response.json();
};

let crashesRead;

/** What ender players reported crashing, by mod and by pair, with each tracking issue; none before anyone has. */
export const loadCrashes = () => {
	crashesRead ??= jsonOrNone('crashes.json');
	crashesRead.catch(() => (crashesRead = undefined));

	return crashesRead;
};

let suggestionsRead;

/** The pairs of mods ender players suggested go well together, as mod pages show them; none before any are. */
export const loadSuggestions = () => {
	suggestionsRead ??= jsonOrNone('suggestions.json');
	suggestionsRead.catch(() => (suggestionsRead = undefined));

	return suggestionsRead;
};

let interestRead;

/** What players asked of each mod's author, and when an author was told; none before anyone has asked. */
export const loadInterest = () => {
	interestRead ??= Promise.all([jsonOrNone('interest.json'), jsonOrNone('notices.json')]).then(
		([interest, notices]) => ({ interest, notices }),
	);
	interestRead.catch(() => (interestRead = undefined));

	return interestRead;
};

/** Forgets every file this module has read, so the next ask reads it again: a test's page is served only its own. */
export const forgetLoaded = () => {
	listing = versions = themes = packs = modrinthIds = explanations = shots = undefined;
	crashesRead = suggestionsRead = interestRead = undefined;
};
