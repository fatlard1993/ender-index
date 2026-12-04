/**
 * Words that say nothing about what a mod is: the commonest of English, and what every mod's text says of itself.
 * A theme has to be something a mod is about, so these are never one.
 */
const NOISE = new Set(
	`the and for with that this your you are from into its not but has have had any when will new use used uses using
	all can also more most much many some each every other others than then there here what which who whom whose how
	why where while about over under after before again once only very just like them they their theirs our ours out
	one two three first last same such both few lot lots way ways well get gets got make makes made making let lets
	allow allows allowed add adds added adding now still even ever never always often sometimes something anything
	nothing everything thing things stuff kind sort type types part parts set sets keep keeps take takes give gives
	put puts see seen show shows look looks find found work works working run runs running come comes go goes going
	need needs want wants try tries able unable without within through between around across along against during
	instead rather quite really simply simple small big little large great good better best bad worse old new newer
	own another whatever however also each per via etc yes off back down near far long short high low full empty
	mod mods modded modding minecraft mojang fabric forge quilt neoforge fabricmc loader version versions release
	releases update updates updated port ported fork forked based compatible compatibility compat support supports
	supported feature features featuring various extra additional improve improves improved improvement tweak tweaks
	fix fixes fixed bug bugs issue issues config configs configurable configuration option options setting settings
	player players game games server servers client clients side vanilla style custom customizable customisable
	java api library lib core common utility utilities util addon addons plugin plugins integration integrations
	mixin mixins minecraft's mod's it's don't can't won't isn't open source driven gameplay special friendly progression
	system systems advanced mode modes remove removes automatically automatic inspired unofficial legacy modern different
	provide provides addition change changes disable disables display displays list name names play data enable enables
	easy easily quick quickly fast faster lightweight useful nice cool fun random certain specific general basic
	official original another example template current default new standalone multi single able also block blocks
	item items world worlds entity entities related existing reduce prevent plus variant extension module expansion
	overhaul patch test testing level toggle event file hide rate themed bring real`.split(/\s+/),
);

/**
 * What every mod runs on or is built with, which says nothing of what it is about. Most libraries add nothing to the
 * game and are left out by that; these add a little, as Patchouli adds its book, and are named here.
 */
const PLATFORM =
	/^(minecraft|java|fabricloader|fabric-loader|fabric-api|fabric|quilt_loader|quilted_fabric_api|qsl|forge|neoforge|javafml|fabric-.*-v\d|fabric-language-.*|.*config.*|.*-lib|.*lib|architectury.*|cloth.*|kotlin.*|patchouli|bookshelf|framework)$/;

/** Plurals no rule reads right. */
const IRREGULAR = new Map(
	Object.entries({
		leaves: 'leaf',
		wolves: 'wolf',
		shelves: 'shelf',
		bookshelves: 'bookshelf',
		knives: 'knife',
		elves: 'elf',
		dwarves: 'dwarf',
		halves: 'half',
		scarves: 'scarf',
		thieves: 'thief',
		mice: 'mouse',
		geese: 'goose',
		teeth: 'tooth',
		children: 'child',
	}),
);

/** Words ending in s that are not plurals. */
const SINGULAR = new Set(
	`alias asbestos atlas bias biogas canvas chaos christmas cosmos gas kudos lens mars mythos news pathos physics series
	species thermos`.split(/\s+/),
);

/** A plural read as its singular, so a mod of `ships` and one of a `ship` share it. */
export const stem = word => {
	if (IRREGULAR.has(word)) return IRREGULAR.get(word);
	if (SINGULAR.has(word)) return word;
	if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
	if (word.endsWith('axes')) return word.slice(0, -1);
	if (word.endsWith('aches')) return word.slice(0, -1);
	if (word.length > 4 && /(ch|sh|ss|x|zz)es$/.test(word)) return word.slice(0, -2);
	if (word.length > 3 && /[^siu]s$/.test(word)) return word.slice(0, -1);

	return word;
};

export const words = text =>
	(
		String(text ?? '')
			.toLowerCase()
			.replaceAll(/quality[\s-]+of[\s-]+life/g, 'qol')
			.match(/[a-z][a-z\d]{2,}/g) ?? []
	)
		.filter(word => !NOISE.has(word))
		.map(stem)
		.filter(word => !NOISE.has(word));

/**
 * How much one kind of evidence counts towards a tag: what a jar adds most, a word in one text least. A mod it only
 * suggests is something it works with, not something it is, so that alone is too little.
 */
const WEIGHT = { content: 3, relation: 2, topic: 2, suggestion: 1, text: 1 };

/** The share of what a mod adds whose names must use a word for it to say what the whole mod is about. */
const SUBJECT = 0.25;

/** Below this a tag is not a repository's: a word once in one text is a mention, not a theme. */
const ENOUGH = 2;

/**
 * Vanilla's sets, by the theme a mod adding several of one is about: a wood's planks, slabs and doors in every colour
 * name a dozen members and are one thing. With them comes what their members' names leave behind, as light blue and
 * dark oak leave light and dark.
 */
const FAMILIES = {
	color: {
		members: 'white orange magenta yellow lime pink gray grey cyan purple blue brown green red black',
		with: 'light',
	},
	wood: { members: 'oak spruce birch jungle acacia mangrove cherry crimson warped plank stripped', with: 'dark pale' },
	tool: { members: 'sword axe pickaxe shovel hoe' },
	armor: { members: 'helmet chestplate legging boot' },
	building: { members: 'slab stair wall fence door trapdoor button pressure plate' },
};
const familyOf = new Map(
	Object.entries(FAMILIES).flatMap(([family, { members }]) => members.split(' ').map(member => [member, family])),
);

/** A spawn egg's name, which says a mod adds a mob rather than that it is about eggs. */
const SPAWN_EGG = /\bspawn[\s_-]*eggs?\b/i;

/**
 * The words of what a mod adds, each with how many of its names use it, with vanilla's sets folded in: two members or
 * more of one are its family, named as often as its members together, and a member alone is itself, as a mod of
 * swords is about swords. A spawn egg is the mob it hatches.
 */
const folded = names => {
	const spread = new Map();
	const count = word => spread.set(word, (spread.get(word) ?? 0) + 1);

	for (const name of names) {
		const mob = SPAWN_EGG.test(name);

		if (mob) count('mob');
		for (const word of new Set(words(mob ? name.replace(SPAWN_EGG, ' ') : name))) count(word);
	}

	const present = Map.groupBy(
		[...spread.keys()].filter(word => familyOf.has(word)),
		word => familyOf.get(word),
	);

	for (const [family, members] of present) {
		if (members.length < 2) continue;

		spread.set(
			family,
			members.reduce((sum, member) => sum + spread.get(member), 0),
		);
		for (const word of [...members, ...(FAMILIES[family].with?.split(' ') ?? [])]) spread.delete(word);
	}

	return spread;
};

/** What a jar adds that is a theme by itself, by the data it ships. */
const SHIPS = { worldgen: 'worldgen', structure: 'structure', dimension: 'dimension', enchantment: 'enchantment' };

/**
 * A repository's own tags, each with how strongly its jars and texts back it and where that came from: the names of
 * what its jars add, the data they ship, the mods they need or suggest, the topics it goes by, and the words its texts
 * use more than once. Each is counted once however many jars carry it: a mod built for two loaders says nothing twice.
 * Each also says how much of that backing speaks of the whole mod: a word in what its jars add names a part unless a
 * quarter of their names use it, and the data and shaders they ship are enough to say a mod is about them but less
 * than anything its texts, topics or relations say, since a mod about something else ships a little of them too.
 * A mod it needs or suggests is a theme only when `adds` says that mod adds to the game: one that adds nothing is
 * plumbing, which every kind of mod is built on.
 */
export const tagsOf = ({ mods = [], contents = [], topics = [], texts = [], adds = () => false }) => {
	const tags = new Map();
	const back = (tag, from, whole = WEIGHT[from]) => {
		const kept = tags.get(tag) ?? { weight: 0, whole: 0, from: new Set() };

		kept.weight += WEIGHT[from];
		kept.whole += whole;
		kept.from.add(from);
		tags.set(tag, kept);
	};

	const shipped = contents.filter(Boolean);
	const names = new Set(shipped.flatMap(content => Object.values(content.names ?? {}).flat()));

	for (const [word, spread] of folded(names))
		back(word, 'content', spread >= names.size * SUBJECT ? WEIGHT.content : 0);
	for (const data of new Set(shipped.flatMap(content => content.data ?? [])))
		if (Object.hasOwn(SHIPS, data)) back(SHIPS[data], 'content', ENOUGH);
	if (shipped.some(content => content.names?.biome?.length)) back('biome', 'content', ENOUGH);
	if (shipped.some(content => content.shaders)) back('shader', 'content', ENOUGH);

	const own = new Set(mods.map(mod => mod.id));
	const relied = new Set(mods.flatMap(mod => mod.depends ?? []));
	const suggested = new Set(mods.flatMap(mod => mod.suggests ?? []).filter(id => !relied.has(id)));
	const relating = (ids, from) => {
		for (const id of ids) if (!own.has(id) && !PLATFORM.test(id) && adds(id)) back(stem(id.toLowerCase()), from);
	};

	relating(relied, 'relation');
	relating(suggested, 'suggestion');

	for (const word of new Set(topics.flatMap(topic => words(topic.replaceAll('-', ' '))))) back(word, 'topic');

	for (const text of new Set(texts.filter(Boolean))) for (const word of new Set(words(text))) back(word, 'text');

	return new Map([...tags].filter(([, { weight }]) => weight >= ENOUGH));
};

/** The fewest repositories a theme is shared by: fewer and it relates nothing, it only describes one mod. */
export const FEWEST = 4;

/** The largest share of the index a theme may cover: past it, it tells no mod apart. */
export const WIDEST = 0.06;

/** How much two tags' repositories have to coincide to be one theme under two names. */
export const TOGETHER = 0.5;

/** The fewest repositories a theme a mod is listed with is shared by: fewer, and it names a few mods, not a kind. */
export const BROAD = 25;

/** The most themes a repository is listed with, to show and to filter by: its best backed, and of those the rarest. */
export const THEMES_EACH = 4;

/** The most traits a repository is given, to find mods alike by: its best backed and rarest. */
export const TRAITS_EACH = 8;

/**
 * The themes a whole index's tags come down to. A tag shared by too few repositories or too many is dropped; tags
 * whose repositories mostly coincide are one theme, named by the most common of them. Each repository is given two
 * lists of them. Its tags are themes shared widely enough to be a kind of mod, best backed by what speaks of the whole
 * mod first: what it is, to show and filter by. Its traits are best backed and rarest first: what tells it apart, to
 * find the mods most like it. Each theme listed has its other names and how many repositories have it among their
 * tags, which is what filtering by it shows; one that fewer than FEWEST have there is left out of the list.
 */
export const coalesce = tagged => {
	const holders = new Map();

	for (const [key, tags] of tagged) {
		for (const tag of tags.keys()) {
			if (!holders.has(tag)) holders.set(tag, new Set());

			holders.get(tag).add(key);
		}
	}

	const widest = Math.max(FEWEST, tagged.size * WIDEST);
	const kept = [...holders.keys()]
		.filter(tag => holders.get(tag).size >= FEWEST && holders.get(tag).size <= widest)
		.sort((a, b) => holders.get(b).size - holders.get(a).size || a.localeCompare(b));
	const named = new Map(kept.map(tag => [tag, tag]));
	const themeOf = tag => (named.get(tag) === tag ? tag : themeOf(named.get(tag)));

	const keptOf = new Map();

	for (const [at, tag] of kept.entries()) {
		for (const key of holders.get(tag)) {
			if (!keptOf.has(key)) keptOf.set(key, []);

			keptOf.get(key).push(at);
		}
	}

	for (const [at, tag] of kept.entries()) {
		const shared = new Map();

		for (const key of holders.get(tag)) {
			for (const other of keptOf.get(key)) if (other < at) shared.set(other, (shared.get(other) ?? 0) + 1);
		}

		const size = holders.get(tag).size;
		let first;

		for (const [other, both] of shared) {
			if ((first === undefined || other < first) && both / (size + holders.get(kept[other]).size - both) >= TOGETHER)
				first = other;
		}

		if (first !== undefined) named.set(themeOf(tag), themeOf(kept[first]));
	}

	const themes = new Map();

	for (const tag of kept) {
		const theme = themeOf(tag);
		const found = themes.get(theme) ?? { tag: theme, aliases: [], holders: new Set() };

		if (tag !== theme) found.aliases.push(tag);
		for (const key of holders.get(tag)) found.holders.add(key);
		themes.set(theme, found);
	}

	const size = theme => themes.get(theme).holders.size;
	const rarity = theme => Math.log(tagged.size / size(theme));
	const first = (scored, most, order) =>
		[...scored]
			.sort(order)
			.slice(0, most)
			.map(([theme]) => theme);
	const each = new Map(
		[...tagged].map(([key, tags]) => {
			const backing = new Map();
			const whole = new Map();
			const strongest = (into, theme, weight) => into.set(theme, Math.max(into.get(theme) ?? 0, weight));

			for (const [tag, kept] of tags) {
				if (!named.has(tag)) continue;

				strongest(backing, themeOf(tag), kept.weight);
				strongest(whole, themeOf(tag), kept.whole);
			}

			const broad = [...whole].filter(([theme, weight]) => weight >= ENOUGH && size(theme) >= BROAD);

			return [
				key,
				{
					tags: first(broad, THEMES_EACH, (a, b) => b[1] - a[1] || size(a[0]) - size(b[0]) || a[0].localeCompare(b[0])),
					traits: first(
						[...backing].map(([theme, weight]) => [theme, weight * rarity(theme)]),
						TRAITS_EACH,
						(a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
					),
				},
			];
		}),
	);
	const shown = new Map();

	for (const { tags } of each.values()) for (const tag of tags) shown.set(tag, (shown.get(tag) ?? 0) + 1);

	return {
		themes: [...shown]
			.filter(([, count]) => count >= FEWEST)
			.map(([tag, count]) => ({ tag, aliases: themes.get(tag).aliases, count }))
			.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
		each,
	};
};
