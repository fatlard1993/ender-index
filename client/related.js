import { fit, ownerOf } from 'ender-launcher/rank';

import { collectionKey, titleOf } from './search';

const byStars = (a, b) => (b.stars ?? 0) - (a.stars ?? 0);

/** The least two mods have to share to be called alike: two traits of middling rarity, or one rare one. */
const ALIKE = Math.log(50);

const indexes = new WeakMap();

/**
 * A listing looked up every way relations are found, made once for it: a page asks about one mod, and the site's build
 * about every mod in turn, which by scanning the listing for each took an hour. What each function answers is as it
 * was by scanning; ties keep the listing's order.
 */
const indexOf = listing => {
	let index = indexes.get(listing);

	if (index !== undefined) return index;

	const reverse = field => {
		const naming = new Map();

		for (const other of listing)
			for (const key of new Set(other[field] ?? [])) naming.set(key, [...(naming.get(key) ?? []), other]);

		return naming;
	};
	const counts = new Map();
	const byTag = new Map();

	for (const entry of listing)
		for (const tag of new Set(entry.traits ?? [])) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
			byTag.set(tag, [...(byTag.get(tag) ?? []), entry]);
		}

	index = {
		order: new Map(listing.map((entry, at) => [entry, at])),
		byKey: new Map(listing.map(other => [collectionKey(other), other])),
		byOwner: Map.groupBy(listing, other => ownerOf(other)),
		byName: Map.groupBy(listing, other => titleOf(other).toLowerCase()),
		needing: reverse('needs'),
		naming: { suggests: reverse('suggests'), breaks: reverse('breaks'), conflicts: reverse('conflicts') },
		// How rare each trait is across a listing: one few mods share says more when two do
		rarity: new Map([...counts].map(([tag, count]) => [tag, Math.log(listing.length / count)])),
		byTag,
	};
	indexes.set(listing, index);

	return index;
};

const inOrder = (index, entries) => entries.toSorted((a, b) => index.order.get(a) - index.order.get(b));

/** The rest of the mods its owner has in the index, the most starred first. */
export const sameAuthor = (entry, listing) =>
	(indexOf(listing).byOwner.get(ownerOf(entry)) ?? []).filter(other => other !== entry).toSorted(byStars);

/**
 * The mod in the index that a search for its name finds first, where it is not that mod itself: another of the same
 * name with more stars, or as many and listed earlier. A port or a copy keeps a mod's name, so this is how one is told
 * from the mod it copied.
 */
export const namesakeOf = (entry, listing) => {
	const index = indexOf(listing);
	const first = (index.byName.get(titleOf(entry).toLowerCase()) ?? []).toSorted(
		(a, b) => byStars(a, b) || index.order.get(a) - index.order.get(b),
	)[0];

	return first && first !== entry ? first : undefined;
};

/**
 * How its page's title tells it from the mod a search for its name finds first: by its owner, or by its repository
 * where its owner has another mod of that name too; false where it is that mod.
 */
export const nameClashOf = (entry, listing) => {
	if (namesakeOf(entry, listing) === undefined) return false;

	const index = indexOf(listing);
	const twin = (index.byName.get(titleOf(entry).toLowerCase()) ?? []).some(
		other => other !== entry && ownerOf(other) === ownerOf(entry),
	);

	return twin ? 'repository' : 'owner';
};

/** The mod it is a copy of, where the index has it with more stars: the one it was forked from, or its namesake. */
export const originalOf = (entry, listing) => {
	const forked = entry.forkOf && indexOf(listing).byKey.get(`${entry.host ?? 'github'}:${entry.forkOf.repo}`);

	return forked && (forked.stars ?? 0) > (entry.stars ?? 0) ? forked : namesakeOf(entry, listing);
};

/** What the crawl resolved its mods to need, in the order it named them. */
export const needsOf = (entry, listing) => {
	const { byKey } = indexOf(listing);

	return (entry.needs ?? []).map(key => byKey.get(key)).filter(Boolean);
};

/** The repositories the crawl resolved to need it, the most starred first. */
export const neededBy = (entry, listing) =>
	(indexOf(listing).needing.get(collectionKey(entry)) ?? []).toSorted(byStars);

/** The repositories it names in one of its declared relations, and those naming it there, the most starred first. */
const declared = (entry, listing, ...fields) => {
	const index = indexOf(listing);
	const key = collectionKey(entry);
	const named = fields.flatMap(field => entry[field] ?? []).map(other => index.byKey.get(other));
	const naming = inOrder(index, [...new Set(fields.flatMap(field => index.naming[field].get(key) ?? []))]);

	return [...new Set([...named, ...naming])].filter(other => other && other !== entry).toSorted(byStars);
};

/** What it says it works with, and what says it works with it. */
export const worksWith = (entry, listing) => declared(entry, listing, 'suggests');

/** What it refuses to run beside, or warns about, either way round. */
export const clashesWith = (entry, listing) => declared(entry, listing, 'breaks', 'conflicts');

/**
 * Other authors' mods sharing its traits, the rarer the shared traits the closer, and the most starred first among
 * equals. Its own author's are listed apart, and `leaving` names the ones already shown elsewhere. Only mods sharing a
 * trait rare enough are looked at: with n traits, one alike shares at least one worth ALIKE / n.
 */
export const similarTo = (entry, listing, { most = 6, leaving = [] } = {}) => {
	const traits = new Set(entry.traits ?? []);

	if (traits.size === 0) return [];

	const index = indexOf(listing);
	const floor = ALIKE / traits.size;
	const shown = new Set([entry, ...leaving]);
	const candidates = new Set(
		[...traits].filter(tag => index.rarity.get(tag) >= floor).flatMap(tag => index.byTag.get(tag) ?? []),
	);

	return inOrder(index, [...candidates])
		.filter(other => !shown.has(other) && ownerOf(other) !== ownerOf(entry))
		.map(other => ({
			other,
			score: [...new Set(other.traits ?? [])]
				.filter(tag => traits.has(tag))
				.reduce((sum, tag) => sum + index.rarity.get(tag), 0),
		}))
		.filter(({ score }) => score >= ALIKE)
		.sort((a, b) => b.score - a.score || byStars(a.other, b.other))
		.slice(0, most)
		.map(({ other }) => other);
};

/**
 * Every relation a mod page shows, in the order it shows them; `alike` leaves out what the others already name, and
 * holds the `alike` most alike, every one alike enough by default.
 */
export const relationsOf = (entry, listing, { alike = Infinity } = {}) => {
	const needs = needsOf(entry, listing);
	const needed = neededBy(entry, listing);
	const works = worksWith(entry, listing);
	const clashes = clashesWith(entry, listing);

	return {
		needs,
		needed,
		works,
		clashes,
		alike: similarTo(entry, listing, { most: alike, leaving: [...needs, ...needed, ...works, ...clashes] }),
	};
};

/** Every jar its record keeps, newest release first, each with the release it came in. */
export const downloadsOf = record =>
	(record.releases ?? []).flatMap(release => release.assets.map(asset => ({ release, asset })));

const describing = ({ release, asset }) => [
	release.tag,
	asset.name,
	...(asset.mods ?? []).flatMap(mod => [mod.name, mod.version, mod.minecraft]),
];

/** The jars that fit a game version and loader, and whose release, file or mods name every word typed. */
export const matchingDownloads = (downloads, { minecraft, loader, text = '' } = {}) => {
	const words = text.toLowerCase().split(/\s+/).filter(Boolean);

	return downloads.filter(
		download =>
			fit(download.asset.mods, { minecraft, loader }) > 0 &&
			words.every(word => describing(download).some(field => field?.toLowerCase().includes(word))),
	);
};

/** The jar to offer first: the newest still there that fits, a full release before a prerelease. */
export const bestDownload = (downloads, fits) => {
	const fitting = downloads.filter(({ asset }) => !asset.gone && fit(asset.mods, fits) === 2);

	return fitting.find(({ release }) => !release.prerelease) ?? fitting[0];
};

/** The released game versions some jar declares, newest first, for choosing among. */
export const downloadVersions = (downloads, versions) =>
	versions.filter(version => downloads.some(({ asset }) => fit(asset.mods, { minecraft: version }) === 2));

/** The loaders its jars are for. */
export const downloadLoaders = downloads => [
	...new Set(downloads.flatMap(({ asset }) => (asset.mods ?? []).map(mod => mod.loader)).filter(Boolean)),
];
