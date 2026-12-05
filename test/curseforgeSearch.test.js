import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { rank } from 'ender-launcher/rank';

import { browser } from './dom';

let restore;
let curseforge;
let modrinth;
let elsewhere;

beforeAll(async () => {
	restore = browser();
	curseforge = await import('../client/curseforgeSearch');
	modrinth = await import('../client/modrinthSearch');
	elsewhere = await import('../client/elsewhere');
});

afterAll(() => restore());

const project = (slug, title, extra) => ({
	id: 1,
	title,
	summary: '',
	thumbnail: `https://media.forgecdn.net/${slug}.png`,
	urls: { curseforge: `https://www.curseforge.com/minecraft/mc-mods/${slug}` },
	downloads: { total: 100 },
	members: [{ username: 'maker' }],
	versions: { 1.9: [], '1.21.1': [], '1.20.1': [], '1.10.2': [], Fabric: [] },
	files: [{ versions: ['Fabric', 'Client', '1.21.1'] }, { versions: ['Forge', '1.20.1'] }],
	...extra,
});

describe('a CurseForge mod a search names, woven into the index', () => {
	test('takes a search of a few words for a slug, and a sentence for none', () => {
		expect(curseforge.slugOf("Nature's Compass")).toBe('natures-compass');
		expect(curseforge.slugOf('  just enough   items ')).toBe('just-enough-items');
		expect(curseforge.slugOf('a mod that adds a map to the corner of the screen')).toBeUndefined();
		expect(curseforge.slugOf(' ')).toBeUndefined();
	});

	test("asks CurseForge's mirror once for each slug, keeping that it has none, and again after it was not ready", async () => {
		const asked = [];
		const answers = {
			'none-here': [new Response('', { status: 404 })],
			building: [new Response('', { status: 202 }), Response.json(project('building', 'Building'))],
		};
		const ask = async url => {
			asked.push(url);

			return answers[url.split('/').pop()].shift();
		};

		expect(await curseforge.curseforgeNamed('none here', { ask })).toBeUndefined();
		expect(await curseforge.curseforgeNamed('none here', { ask })).toBeUndefined();
		await expect(curseforge.curseforgeNamed('building', { ask })).rejects.toThrow('still building');
		expect((await curseforge.curseforgeNamed('building', { ask })).title).toBe('Building');
		expect(asked).toEqual([
			'https://api.cfwidget.com/minecraft/mc-mods/none-here',
			'https://api.cfwidget.com/minecraft/mc-mods/building',
			'https://api.cfwidget.com/minecraft/mc-mods/building',
		]);
	});

	test('fits the game version and loader asked for by one file having both, a quilt instance taking fabric files', () => {
		const found = project('maps', 'Maps');

		expect(curseforge.fitsAsked(found, {})).toBe(true);
		expect(curseforge.fitsAsked(found, { minecraft: '1.21.1', loader: 'fabric' })).toBe(true);
		expect(curseforge.fitsAsked(found, { minecraft: '1.21.1', loader: 'quilt' })).toBe(true);
		expect(curseforge.fitsAsked(found, { minecraft: '1.21.1', loader: 'forge' })).toBe(false);
		expect(curseforge.fitsAsked(found, { minecraft: '1.19.2' })).toBe(false);
	});

	test('is left out when an established repository in the index declares it, by its stars or by mods needing it, or Modrinth found it too', () => {
		const established = curseforge.establishedNames([
			{ repo: 'mezz/JustEnoughItems', stars: 900, latest: { mods: [{ id: 'jei', name: 'Just Enough Items' }] } },
			{ repo: 'copy/maps', stars: 0, latest: { mods: [{ id: 'maps', name: 'Maps' }] } },
			{ repo: 'me/pandorical', stars: 0, usedBy: 73, latest: { mods: [{ id: 'pandorical', name: 'Pandorical' }] } },
		]);

		expect(curseforge.shownAlready(project('jei', 'Just Enough Items (JEI)'), established)).toBe(true);
		expect(curseforge.shownAlready(project('maps', 'Maps'), established)).toBe(false);
		expect(curseforge.shownAlready(project('pandorical', 'Pandorical lib'), established)).toBe(true);
		expect(
			curseforge.shownAlready(project('xaeros-minimap', "Xaero's Minimap"), established, [
				{ slug: 'xaeros-minimap', title: "Xaero's Minimap" },
			]),
		).toBe(true);
	});

	test('comes after the index and Modrinth among matches as good', () => {
		const order = rank(
			elsewhere.weave(
				[
					{
						repo: 'a/compass',
						host: 'github',
						stars: 0,
						targets: [{ loader: 'fabric' }],
						latest: { mods: [{ id: 'compass', name: 'Compass' }] },
					},
				],
				[modrinth.asEntry({ slug: 'compass', title: 'Compass', description: '' })],
				[curseforge.asEntry(project('compass', 'Compass'))],
			),
			'compass',
		).map(({ entry }) => entry.repo);

		expect(order).toEqual(['a/compass', 'modrinth/compass', 'curseforge/compass']);
	});

	test("a CurseForge mod's card says it is on CurseForge and not scanned, its versions newest first, and installs it from there", () => {
		const card = curseforge.curseforgeCard(
			project('natures-compass', "Nature's Compass", { summary: 'Find biomes' }),
		).elem;

		expect(card.textContent).toContain('On CurseForge, not scanned');
		expect(card.textContent).toContain('ender add cf:natures-compass');
		expect(card.textContent).toContain('100 downloads on CurseForge · by maker');
		expect(card.textContent).toContain('1.21.1, 1.20.1, 1.10.2 +1');
		expect(card.textContent).toContain('Fabric');
		expect(card.textContent).toContain('Forge');
		expect(card.querySelector('img').getAttribute('src')).toBe('https://media.forgecdn.net/natures-compass.png');
		expect([...card.querySelectorAll('a')].map(link => link.getAttribute('href'))).toContain(
			'https://www.curseforge.com/minecraft/mc-mods/natures-compass',
		);
	});
});
