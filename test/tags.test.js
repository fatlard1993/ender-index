import { describe, expect, test } from 'bun:test';

import { FEWEST, coalesce, stem, tagsOf, words } from '../src/tags';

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
			mods: [{ id: 'addon', depends: ['create', 'fabric-api', 'cloth-config2'], suggests: ['modmenu', 'jei'] }],
			adds: id => ['create', 'jei'].includes(id),
		});

		expect(tagNames(tags)).toEqual(['create', 'jei']);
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
	const holding = (count, tags, from = 'content') =>
		Array.from({ length: count }, () => new Map(tags.map(tag => [tag, { weight: 3, from: new Set([from]) }])));

	test('merge the tags whose repositories coincide, named by the commonest, and drop the rare and the everywhere', () => {
		const repositories = [
			...holding(6, ['sword', 'pickaxe']),
			...holding(2, ['sword']),
			...holding(5, ['backpack']),
			...holding(FEWEST - 1, ['unique']),
			...holding(60, ['shared-by-all']),
			...holding(300, []),
		];
		const tagged = new Map(repositories.map((tags, at) => [`github:a/${at}`, tags]));

		for (const tags of tagged.values()) tags.set('shared-by-all', { weight: 3, from: new Set(['content']) });

		const { themes, each } = coalesce(tagged);

		expect(themes).toEqual([
			{ tag: 'sword', aliases: ['pickaxe'], count: 8 },
			{ tag: 'backpack', aliases: [], count: 5 },
		]);
		expect(each.get('github:a/0')).toEqual(['sword']);
		expect(each.get('github:a/9')).toEqual(['backpack']);
		expect(each.get('github:a/300')).toEqual([]);
	});
});
