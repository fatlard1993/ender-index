import { BRAND } from './brands';
import { kindOf, titleOf } from './search';

/**
 * Everything a pack installs, each once: its mods and its resource and shader packs, each with the index's entry for
 * it where the index has one (from `byKey`) and where its file comes from, as the pack page's bar counts them.
 */
export const packRows = (pack, byKey = new Map()) => {
	const seen = new Set();

	return [...pack.mods, ...(pack.extras ?? [])].flatMap(mod => {
		const id = mod.key ?? `${mod.kind ?? 'mods'}/${mod.name}/${mod.file ?? ''}/${mod.modrinth ?? mod.curseforge ?? ''}`;

		if (seen.has(id)) return [];

		seen.add(id);

		return [{ mod, indexed: mod.key ? byKey.get(mod.key) : undefined, source: kindOf(mod) ?? 'none' }];
	});
};

/** What a row is called: the index's title for it, else what Modrinth says (`project`), else the pack's own name. */
export const rowName = (row, project) => (row.indexed ? titleOf(row.indexed) : (project?.title ?? row.mod.name));

/** The same for a page that lists every row: a CurseForge manifest says only the number of each project. */
export const shownName = (row, project) => rowName(row, project) ?? `CurseForge project ${row.mod.curseforge}`;

/**
 * The tabs a pack's Mods tab filters by, each with what it lists, what it says of them, and the color of its source:
 * every mod, then by where its jar comes from, then the optional ones, each counting its mods as the pack's bar does;
 * and the resource and shader packs, which are in their tab alone.
 */
export const FILTERS = [
	{ id: 'all', label: 'All', fits: () => true, note: 'Every mod the pack installs, A to Z.' },
	{
		id: 'indexed',
		label: 'In the index',
		color: BRAND.ender,
		fits: row => row.source === 'indexed',
		note: "Read by the index from their source: ender takes each jar from its author's own releases.",
	},
	{
		id: 'modrinth',
		label: 'Modrinth',
		color: BRAND.modrinth,
		fits: row => row.source === 'modrinth',
		note: 'The index has no jar of theirs from their source, so the jar is the one their author put on Modrinth.',
	},
	{
		id: 'curseforge',
		label: 'CurseForge',
		color: BRAND.curseforge,
		fits: row => row.source === 'curseforge',
		note: 'The index has no jar of theirs from their source, so the jar is the one their author put on CurseForge.',
	},
	{
		id: 'link',
		label: 'Own link',
		fits: row => row.source === 'link',
		note: 'Downloaded from the link the pack gives for each.',
	},
	{
		id: 'none',
		label: 'No download',
		fits: row => row.source === 'none',
		note: 'The pack names no Modrinth or CurseForge project and no link for these, so ender import cannot install them.',
	},
	{
		id: 'optional',
		label: 'Optional',
		fits: row => Boolean(row.mod.optional),
		note: 'Each player chooses these: ender web has a switch for each, and ender optional turns one on or off.',
	},
	{
		id: 'extras',
		label: 'Resource and shader packs',
		fits: row => Boolean(row.mod.kind),
		extras: true,
		note: 'Installed into their own folders beside the mods, and turned on when they are new to an instance.',
	},
];

/** Whether a filter lists a row: the resource and shader packs only in their own tab, every mod in the rest that fit it. */
const lists = (filter, row) => Boolean(row.mod.kind) === Boolean(filter.extras) && filter.fits(row);

/** The filters a pack's rows fill, each with how many it lists: All always, the rest only when they list any. */
export const filtersFor = rows =>
	FILTERS.map(filter => ({ ...filter, count: rows.filter(row => lists(filter, row)).length })).filter(
		filter => filter.id === 'all' || filter.count > 0,
	);

/** The rows a filter lists that have every typed word in `textOf` them, A to Z by `nameOf`. */
export const listed = (rows, filterId, words, nameOf, textOf) => {
	const filter = FILTERS.find(each => each.id === filterId) ?? FILTERS[0];
	const lower = words.map(word => word.toLowerCase());

	return rows
		.filter(row => lists(filter, row) && lower.every(word => textOf(row).toLowerCase().includes(word)))
		.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }));
};

/**
 * What a pack's mod is known by when two packs are set side by side: the index's key where the index has it, else the
 * Modrinth or CurseForge project its jar comes from, else its name, as two packs may spell one link differently.
 */
export const sameAs = mod =>
	mod.key ??
	(mod.modrinth && `modrinth:${mod.modrinth}`) ??
	(mod.curseforge && `curseforge:${mod.curseforge}`) ??
	`${mod.kind ?? 'mods'}:${mod.name.toLowerCase()}`;

/**
 * Two packs side by side: what each installs that the other does not and what both do, each a row as packRows makes
 * it, A to Z, and whether they play on one game version and loader. A pack page says no mod's version, so two packs
 * naming one mod are not told apart by which build of it they take.
 */
export const comparePacks = (pack, other, byKey = new Map()) => {
	const byName = (a, b) => shownName(a).localeCompare(shownName(b), undefined, { sensitivity: 'base' });
	const here = packRows(pack, byKey).toSorted(byName);
	const there = packRows(other, byKey).toSorted(byName);
	const hereKeys = new Set(here.map(row => sameAs(row.mod)));
	const thereKeys = new Set(there.map(row => sameAs(row.mod)));

	return {
		onlyHere: here.filter(row => !thereKeys.has(sameAs(row.mod))),
		onlyThere: there.filter(row => !hereKeys.has(sameAs(row.mod))),
		both: here.filter(row => thereKeys.has(sameAs(row.mod))),
		sameGame: pack.minecraft === other.minecraft && pack.loader === other.loader,
	};
};
