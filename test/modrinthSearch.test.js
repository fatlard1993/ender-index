import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { rank } from 'ender-launcher/rank';

import { browser } from './dom';

let restore;
let search;
let modrinth;
let elsewhere;

beforeAll(async () => {
	restore = browser();
	search = await import('../client/search');
	modrinth = await import('../client/modrinthSearch');
	elsewhere = await import('../client/elsewhere');
});

afterAll(() => restore());

const indexed = (repo, id, name, extra) => ({
	repo,
	host: 'github',
	stars: 1,
	description: '',
	targets: [{ loader: 'fabric', minecraft: '~1.21' }],
	latest: { tag: '1.0', published: '2026-10-01T00:00:00Z', mods: [{ id, name, loader: 'fabric' }] },
	...extra,
});

const hit = (slug, title, extra) => ({
	project_id: `id-${slug}`,
	slug,
	title,
	description: '',
	downloads: 10,
	categories: ['fabric'],
	versions: ['1.20.1', '1.21', '1.21.1', '1.21.4'],
	...extra,
});

describe("Modrinth's search, woven into the index's", () => {
	test('leaves out a hit whose project links a repository in the index, whatever its case or host', () => {
		const listed = modrinth.listedKeys([
			indexed('CaffeineMC/sodium', 'sodium', 'Sodium'),
			{ host: 'codeberg', repo: 'quat/mods' },
		]);
		const ids = { 'id-sodium': 'caffeinemc/sodium', 'id-quat': 'codeberg:quat/mods', 'id-other': 'someone/unindexed' };
		const hits = [hit('sodium', 'Sodium'), hit('quat', 'Quat'), hit('other', 'Other'), hit('closed', 'Closed')];

		expect(modrinth.notIndexed(hits, ids, listed).map(found => found.slug)).toEqual(['other', 'closed']);
	});

	test('ranks a hit by how well it matches beside the index, the index first among matches as good', () => {
		const entries = [
			indexed('a/minimap-addon', 'minimapaddon', 'Minimap Addon', { description: 'adds to a minimap' }),
			indexed('b/xaero-tweaks', 'xaerotweaks', 'Xaero Tweaks', { description: "tweaks for xaero's minimap" }),
		];
		const woven = [
			...entries,
			modrinth.asEntry(hit('xaeros-minimap', "Xaero's Minimap", { description: 'A minimap' })),
			modrinth.asEntry(hit('minimap-tweaks', 'Minimap Tweaks', { description: 'tweaks to a minimap' })),
		];
		const order = rank(woven, "xaero's minimap").map(({ entry }) => entry.repo);

		expect(order[0]).toBe('modrinth/xaeros-minimap');
		expect(order).not.toContain('modrinth/minimap-tweaks');

		const tied = rank(
			elsewhere.weave(
				[
					indexed('c/backpacks', 'backpacks', 'Backpacks', {
						stars: 0,
						latest: { mods: [{ id: 'backpacks', name: 'Backpacks', loader: 'fabric' }] },
					}),
				],
				[modrinth.asEntry(hit('backpacks', 'Backpacks'))],
			),
			'backpacks',
		).map(({ entry }) => entry.repo);

		expect(tied).toEqual(['c/backpacks', 'modrinth/backpacks']);
	});

	test('a hit fits the loader and game version Modrinth already fit it to', () => {
		const woven = [modrinth.asEntry(hit('zoomify', 'Zoomify'), { loader: 'fabric' })];

		expect(rank(woven, 'zoomify', { minecraft: '1.21.1', loader: 'fabric' })).toHaveLength(1);
	});

	test('asks Modrinth for mods of the game version and loader asked for, a quilt instance taking fabric ones', () => {
		expect(modrinth.facetsFor({})).toEqual([['project_type:mod']]);
		expect(modrinth.facetsFor({ minecraft: '1.21.1', loader: 'quilt' })).toEqual([
			['project_type:mod'],
			['versions:1.21.1'],
			['categories:quilt', 'categories:fabric'],
		]);
	});

	test('asks once for each question, and again after one that failed', async () => {
		const asked = [];
		let failing = true;
		const ask = async url => {
			asked.push(url);

			return failing ? new Response('', { status: 503 }) : Response.json({ hits: [hit('a', 'A')] });
		};

		await expect(modrinth.modrinthHits('once', {}, { ask })).rejects.toThrow('Modrinth answered 503');
		failing = false;
		expect((await modrinth.modrinthHits('once', {}, { ask })).map(found => found.slug)).toEqual(['a']);
		await modrinth.modrinthHits('once', {}, { ask });
		expect(asked).toHaveLength(2);
		expect(new URL(asked[0]).searchParams.get('query')).toBe('once');
	});

	test('is asked only for words typed, best match first, with no filter only the index can answer', () => {
		const typed = { query: 'maps', sort: 'best', avoid: [] };

		expect(search.asksElsewhere(typed)).toBe(true);
		expect(search.asksElsewhere({ ...typed, minecraft: '1.21.1', loader: 'fabric' })).toBe(true);
		expect(search.asksElsewhere({ ...typed, query: ' ' })).toBe(false);
		expect(search.asksElsewhere({ ...typed, elsewhere: false })).toBe(false);
		expect(search.asksElsewhere({ ...typed, sort: 'stars' })).toBe(false);

		for (const filter of [
			{ side: 'client' },
			{ avoid: ['network'] },
			{ support: true },
			{ host: 'github' },
			{ tag: 'maps' },
			{ author: 'github:a' },
			{ starred: true },
			{ released: '90' },
		])
			expect(search.asksElsewhere({ ...typed, ...filter })).toBe(false);

		expect(search.readQuery(search.writeQuery({ query: 'maps', elsewhere: false })).elsewhere).toBe(false);
		expect(search.writeQuery({ query: 'maps' })).toBe('?q=maps');
	});

	test("a hit's card says it is on Modrinth and not scanned, links its page there, and installs it from there", () => {
		const card = modrinth.modrinthCard(
			hit('xaeros-minimap', "Xaero's Minimap", {
				description: 'A minimap',
				icon_url: 'https://cdn.modrinth.com/x.png',
				author: 'xaero96',
			}),
		).elem;

		expect(card.textContent).toContain('On Modrinth, not scanned');
		expect(card.textContent).toContain('ender add mr:xaeros-minimap');
		expect(card.textContent).toContain('by xaero96');
		expect(card.textContent).toContain('1.21.4, 1.21.1, 1.21 +1');
		expect(card.querySelector('img').getAttribute('src')).toBe('https://cdn.modrinth.com/x.png');
		expect([...card.querySelectorAll('a')].map(link => link.getAttribute('href'))).toContain(
			'https://modrinth.com/mod/xaeros-minimap',
		);
		expect(card.style.borderStyle || card.style.border).toContain('dashed');
	});
});
