import { describe, expect, test } from 'bun:test';

import { issueBody } from 'ender-launcher/indexIssues';

import { SHOWN_FROM, recordSuggestion, shownPairs } from '../src/suggestions';

const NOW = Date.parse('2026-12-17T00:00:00Z');
const OLD = '2020-01-01T00:00:00Z';

const suggestion = (mods, hours) => issueBody('suggest', { Mods: mods.join('\n'), Hours: String(hours) });

const count = reports =>
	reports.reduce(
		(pairs, [login, mods, hours, accountCreated = OLD]) =>
			recordSuggestion({ body: suggestion(mods, hours), login, accountCreated, now: NOW, pairs }).pairs,
		{},
	);

describe('counting suggestions', () => {
	test('counts each pair of a suggestion once per player, with the most hours behind it', () => {
		const pairs = count([
			['ann', ['github:a/sodium', 'github:b/iris', 'codeberg:c/map'], 10],
			['ann', ['github:b/iris', 'github:a/sodium'], 100],
			['bob', ['github:a/sodium', 'github:b/iris'], 50],
		]);

		expect(Object.keys(pairs).toSorted()).toEqual([
			'codeberg:c/map + github:a/sodium',
			'codeberg:c/map + github:b/iris',
			'github:a/sodium + github:b/iris',
		]);
		expect(pairs['github:a/sodium + github:b/iris'].players).toHaveLength(2);
		expect(pairs['github:a/sodium + github:b/iris'].hours).toBe(100);
		expect(JSON.stringify(pairs)).not.toContain('ann');
	});

	test('counts nothing from a new account, or that ender did not write', () => {
		const young = recordSuggestion({
			body: suggestion(['github:a/b', 'github:c/d'], 10),
			login: 'fresh',
			accountCreated: '2026-12-10T00:00:00Z',
			now: NOW,
		});

		expect(young).toMatchObject({ counted: false, pairs: {}, say: expect.stringContaining('30 days') });
		expect(
			recordSuggestion({ body: '### Mods\n\ngithub:a/b\n', login: 'ann', accountCreated: OLD, now: NOW }).counted,
		).toBe(false);
	});
});

describe('the pairs mod pages show', () => {
	const listing = [
		{ host: 'github', repo: 'CaffeineMC/sodium' },
		{ host: 'github', repo: 'IrisShaders/Iris', suggests: [] },
		{ host: 'codeberg', repo: 'me/map' },
		{ host: 'github', repo: 'me/other' },
		{ host: 'github', repo: 'me/third' },
		{ host: 'github', repo: 'old/gone', archived: true },
		{ host: 'github', repo: 'declares/addon', suggests: ['github:CaffeineMC/sodium'] },
		{ host: 'github', repo: 'needs/lib', needs: ['codeberg:me/map'] },
	];
	const suggested = (a, b, players = SHOWN_FROM) => [
		`${a} + ${b}`,
		{ players: Array.from({ length: players }, (_, at) => `p${at}`), hours: 50 },
	];

	test('are those enough players suggested, spelled as the listing spells them', () => {
		const pairs = Object.fromEntries([
			suggested('github:caffeinemc/sodium', 'github:irisshaders/iris'),
			suggested('codeberg:me/map', 'github:caffeinemc/sodium', SHOWN_FROM - 1),
		]);

		expect(shownPairs(pairs, listing)).toEqual([
			{
				mods: ['github:CaffeineMC/sodium', 'github:IrisShaders/Iris'],
				tiles: [
					expect.objectContaining({ host: 'github', repo: 'CaffeineMC/sodium' }),
					expect.objectContaining({ host: 'github', repo: 'IrisShaders/Iris' }),
				],
				players: SHOWN_FROM,
				hours: 50,
			},
		]);
	});

	test("show a pair of one owner's mods, which the owner has not declared together", () => {
		expect(shownPairs(Object.fromEntries([suggested('github:me/other', 'github:me/third')]), listing)).toEqual([
			expect.objectContaining({ mods: ['github:me/other', 'github:me/third'] }),
		]);
	});

	test('leave out a pair either mod declares or needs, and one with a mod no longer listed', () => {
		const pairs = Object.fromEntries([
			suggested('github:caffeinemc/sodium', 'github:declares/addon'),
			suggested('codeberg:me/map', 'github:needs/lib'),
			suggested('github:caffeinemc/sodium', 'github:old/gone'),
			suggested('github:caffeinemc/sodium', 'github:never/listed'),
		]);

		expect(shownPairs(pairs, listing)).toEqual([]);
	});
});

describe("what a mod's page says ender players run it with", () => {
	test('is each other mod of a shown pair holding it, the most suggested first', async () => {
		const { runWith } = await import('../client/runWith');
		const shown = [
			{ mods: ['github:a/sodium', 'github:b/iris'], players: 3, hours: 50 },
			{ mods: ['codeberg:c/map', 'github:a/sodium'], players: 7, hours: 1000 },
			{ mods: ['codeberg:c/map', 'github:b/iris'], players: 4, hours: 10 },
		];

		expect(runWith({ shown }, 'github:a/sodium')).toEqual([
			{ other: { host: 'codeberg', repo: 'c/map' }, players: 7, hours: 1000 },
			{ other: { host: 'github', repo: 'b/iris' }, players: 3, hours: 50 },
		]);
		expect(runWith({}, 'github:a/sodium')).toEqual([]);

		const tile = { host: 'github', repo: 'b/iris', stars: 40, description: 'Shaders' };

		expect(
			runWith(
				{ shown: [{ mods: ['github:a/sodium', 'github:b/iris'], tiles: [{}, tile], players: 3, hours: 10 }] },
				'github:a/sodium',
			),
		).toEqual([{ other: tile, players: 3, hours: 10 }]);
	});
});

describe("a mod page's Related tab", () => {
	test('shows for a mod whose only relation is a mod ender players run it with', async () => {
		const { showsRelated } = await import('../client/runWith');

		expect(showsRelated([], 0)).toBe(false);
		expect(showsRelated([], 2)).toBe(true);
		expect(showsRelated(['group'], 0)).toBe(true);
	});
});
