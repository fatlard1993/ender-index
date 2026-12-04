import { describe, expect, test } from 'bun:test';

import { BROAD, FEWEST, coalesce, stem, tagsOf, words } from '../src/tags';

const tagNames = tags => [...tags.keys()].sort();

describe("a repository's own tags", () => {
	test('read what its jars add, the data they ship and its shaders, a plural as its singular', () => {
		const tags = tagsOf({
			contents: [{ names: { item: ['Ship Helm', 'Paddles'], entity: ['Ship'] }, data: ['worldgen'], shaders: true }],
		});

		expect(tagNames(tags)).toEqual(['helm', 'paddle', 'shader', 'ship', 'worldgen']);
		expect(tags.get('ship').from).toEqual(new Set(['content']));
		expect(stem('ponies')).toBe('pony');
		expect(stem('iris')).toBe('iris');
	});

	test("fold several of one of vanilla's sets into its family, and keep a member alone as itself", () => {
		const tags = tagsOf({
			contents: [
				{
					names: {
						block: ['Maple Planks', 'Maple Slab', 'Maple Stairs', 'Light Blue Lamp', 'Red Lamp', 'Dark Oak Crate'],
						item: ['Ember Sword'],
					},
				},
			],
		});

		expect(tagNames(tags)).toEqual(['building', 'color', 'crate', 'ember', 'lamp', 'maple', 'sword', 'wood']);
	});

	test('take a mod it needs or suggests only when that mod adds to the game, and never the platform', () => {
		const tags = tagsOf({
			mods: [
				{ id: 'addon', depends: ['create', 'fabric-api', 'cloth-config2', 'patchouli'], suggests: ['modmenu', 'jei'] },
			],
			texts: ['Works with JEI'],
			adds: id => ['create', 'jei', 'patchouli'].includes(id),
		});

		expect(tagNames(tags)).toEqual(['create', 'jei']);
	});

	test('take a mod it only suggests as less than one it needs: not a tag by that alone', () => {
		const adds = () => true;
		const suggested = tagsOf({ mods: [{ id: 'addon', suggests: ['hexcasting'] }], adds });
		const both = tagsOf({ mods: [{ id: 'addon', depends: ['hexcasting'], suggests: ['hexcasting'] }], adds });

		expect(tagNames(suggested)).toEqual([]);
		expect(both.get('hexcasting').weight).toBe(2);
	});

	test('read a spawn egg as the mob it hatches, not as an egg', () => {
		const tags = tagsOf({ contents: [{ names: { item: ['Ostrich Spawn Egg', 'Yak Spawn Egg', 'Saddle Bag'] } }] });

		expect(tagNames(tags)).toEqual(['bag', 'mob', 'ostrich', 'saddle', 'yak']);
		expect(tags.get('mob').whole).toBe(3);
	});

	test('read a mod it relates to by its id as a singular, so `origins` meets the word `origin`', () => {
		const tags = tagsOf({ mods: [{ id: 'addon', depends: ['origins'] }], adds: () => true });

		expect(tagNames(tags)).toEqual(['origin']);
	});

	test('read -es plurals, irregular plurals and words ending in s that are no plural', () => {
		const read = Object.fromEntries(
			['torches', 'boxes', 'glasses', 'witches', 'axes', 'pickaxes', 'caches', 'leaves', 'wolves', 'berries']
				.concat(['series', 'chaos', 'atlas', 'canvas', 'christmas', 'ships', 'boss', 'iris', 'constructor'])
				.map(word => [word, stem(word)]),
		);

		expect(read).toEqual({
			torches: 'torch',
			boxes: 'box',
			glasses: 'glass',
			witches: 'witch',
			axes: 'axe',
			pickaxes: 'pickaxe',
			caches: 'cache',
			leaves: 'leaf',
			wolves: 'wolf',
			berries: 'berry',
			series: 'series',
			chaos: 'chaos',
			atlas: 'atlas',
			canvas: 'canvas',
			christmas: 'christmas',
			ships: 'ship',
			boss: 'boss',
			iris: 'iris',
			constructor: 'constructor',
		});
	});

	test("read quality of life as one word, and none of the words any mod's text might say", () => {
		expect(words('Food-related HUD tweaks for existing worlds, a quality-of-life patch')).toEqual([
			'food',
			'hud',
			'qol',
		]);
	});

	test('take the words of the topics it goes by, and none of the ones that say nothing', () => {
		const tags = tagsOf({ topics: ['airships', 'minecraft-mod', 'fabric'] });

		expect(tagNames(tags)).toEqual(['airship']);
		expect(tags.get('airship').from).toEqual(new Set(['topic']));
	});

	test('take a word only when more than one of its texts uses it, and no word that says nothing', () => {
		const tags = tagsOf({ texts: ['Backpacks for everyone', 'A simple mod that adds backpacks', 'Fabric mod'] });

		expect(tagNames(tags)).toEqual(['backpack']);
	});

	test('count what a mod says once, however many loaders its jars are built for', () => {
		const jar = { names: { item: ['Zephyr Wand'] }, data: ['worldgen'] };
		const once = tagsOf({ contents: [jar], texts: ['Zephyr', 'A glider'] });
		const twice = tagsOf({ contents: [jar, jar], texts: ['Zephyr', 'A glider', 'Zephyr', 'A glider'] });

		expect(tagNames(twice)).toEqual(tagNames(once));
		expect(twice.get('wand').weight).toBe(once.get('wand').weight);
		expect(twice.get('worldgen').weight).toBe(once.get('worldgen').weight);
	});
});

describe("the index's themes", () => {
	const backed = (weight, whole = weight) => ({ weight, whole, from: new Set(['content']) });
	const holding = (count, tags, kept = backed(3)) =>
		Array.from({ length: count }, () => new Map(tags.map(tag => [tag, kept])));
	const index = repositories => new Map(repositories.map((tags, at) => [`github:a/${at}`, tags]));
	const filler = holding(1000, []);

	test('merge the tags whose repositories coincide, named by the commonest, and drop the rare and the everywhere', () => {
		const tagged = index([
			...holding(BROAD, ['sword', 'pickaxe']),
			...holding(2, ['sword']),
			...holding(BROAD, ['backpack']),
			...holding(FEWEST - 1, ['unique']),
			...filler,
		]);

		for (const tags of tagged.values()) tags.set('shared-by-all', backed(3));

		const { themes, each } = coalesce(tagged);

		expect(themes).toEqual([
			{ tag: 'sword', aliases: ['pickaxe'], count: BROAD + 2 },
			{ tag: 'backpack', aliases: [], count: BROAD },
		]);
		expect(each.get('github:a/0')).toEqual({ tags: ['sword'], traits: ['sword'] });
		expect(each.get(`github:a/${BROAD + 2}`)).toEqual({ tags: ['backpack'], traits: ['backpack'] });
		expect(each.get(`github:a/${2 * BROAD + 2 + FEWEST}`)).toEqual({ tags: [], traits: [] });
	});

	test('list as tags what speaks of the whole mod and is a kind of mod, and as traits what is rarest', () => {
		const mod = new Map([
			['storage', backed(2)],
			['stone', backed(3, 0)],
			['goblet', backed(3)],
		]);
		const tagged = index([
			mod,
			...holding(BROAD, ['storage'], backed(2)),
			...holding(BROAD, ['stone']),
			...holding(FEWEST, ['goblet']),
			...filler,
		]);
		const { each } = coalesce(tagged);

		expect(each.get('github:a/0')).toEqual({ tags: ['storage'], traits: ['goblet', 'stone', 'storage'] });
	});

	test('count a theme by the repositories listing it among their tags, which is what filtering by it shows', () => {
		const crowded = new Map([...['a', 'b', 'c', 'd'].map(tag => [tag, backed(6)]), ['storage', backed(2)]]);
		const themed = listing =>
			coalesce(
				index([
					...holding(listing, ['storage'], backed(2)),
					...Array.from({ length: BROAD }, () => new Map(crowded)),
					...['a', 'b', 'c', 'd'].flatMap(tag => holding(BROAD, [tag])),
					...filler,
				]),
			);
		const { themes, each } = themed(FEWEST);

		expect(each.get(`github:a/${FEWEST}`).tags).toEqual(['a', 'b', 'c', 'd']);
		expect(themes.find(theme => theme.tag === 'storage').count).toBe(FEWEST);
		expect(themed(FEWEST - 1).themes.find(theme => theme.tag === 'storage')).toBeUndefined();
	});
});
