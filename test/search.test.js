import { describe, expect, test } from 'bun:test';

import { reposFrom } from '../src/discover';
import { buildSearch, holdsNow } from '../src/search';

const asset = extra => ({
	name: 'mod.jar',
	sha256: 'x',
	mods: [{ loader: 'fabric', id: 'mod', name: 'Mod', minecraft: '>=1.21', environment: '*', depends: [] }],
	scan: { capabilities: { network: {} } },
	...extra,
});

const record = (repo, releases, extra) => ({ repo, host: 'github', stars: 1, releases, ...extra });

describe('the search file', () => {
	test('lists the newest release that is not a prerelease, with what it declares and can reach', () => {
		const [entry] = buildSearch([
			record('a/mod', [
				{ tag: '2.0-beta', prerelease: true, assets: [asset()] },
				{ tag: '1.0', prerelease: false, assets: [asset()] },
			]),
		]);

		expect(entry.latest.tag).toBe('1.0');
		expect(entry.latest.mods).toEqual([
			{ loader: 'fabric', id: 'mod', name: 'Mod', minecraft: '>=1.21', environment: '*' },
		]);
		expect(entry.latest.capabilities).toEqual(['network']);
		expect(entry.latest.provides).toEqual([]);
		expect(entry.replaced).toBe(false);
	});

	test('carries what Modrinth says it is published for, by its repository in any case, and nothing where it says nothing', () => {
		const [published, unpublished] = buildSearch(
			[record('a/Mod', [{ tag: '1.0', assets: [asset()] }]), record('b/other', [{ tag: '1.0', assets: [asset()] }])],
			undefined,
			{},
			{},
			{ 'github:a/mod': { slug: 'mod', minecraft: '1.21.11', loaders: ['fabric'] } },
		);

		expect(published.modrinth).toEqual({ slug: 'mod', minecraft: '1.21.11', loaders: ['fabric'] });
		expect('modrinth' in unpublished).toBe(false);
	});

	test('lists what the newest release warns of, whose secrets it names, and what it found that the one before did not', () => {
		const entries = buildSearch([
			record('a/quiet', [{ tag: '1.0', prerelease: false, assets: [asset()] }]),
			record('a/loud', [
				{
					tag: '1.1',
					prerelease: false,
					assets: [
						asset({
							scan: {
								capabilities: { network: {}, exec: {} },
								signals: { webhook: {} },
								secrets: { discord: {} },
								hidden: ['data.bin'],
							},
						}),
					],
				},
				{ tag: '1.0', prerelease: false, assets: [asset()] },
			]),
		]);
		const quiet = entries.find(({ repo }) => repo === 'a/quiet');
		const loud = entries.find(({ repo }) => repo === 'a/loud');

		expect(quiet.latest).not.toHaveProperty('warnings');
		expect(quiet.latest).not.toHaveProperty('gained');
		expect(loud.latest).toMatchObject({
			warnings: ['hidden', 'webhook'],
			secrets: ['discord'],
			gained: ['exec', 'hidden', 'secrets:discord', 'webhook'],
		});
	});

	test('lists every loader and game range any watched release targets', () => {
		const [entry] = buildSearch([
			record('a/mod', [
				{ tag: '2.0', prerelease: false, assets: [asset()] },
				{
					tag: '1.0',
					prerelease: false,
					assets: [asset({ mods: [{ loader: 'neoforge', id: 'mod', minecraft: '[1.21,1.22)' }] })],
				},
			]),
		]);

		expect(entry.targets).toEqual([
			{ loader: 'fabric', minecraft: '>=1.21' },
			{ loader: 'neoforge', minecraft: '[1.21,1.22)' },
		]);
	});

	test('falls back to a prerelease when that is all there is', () => {
		expect(
			buildSearch([record('a/mod', [{ tag: '1.0-beta', prerelease: true, assets: [asset()] }])])[0].latest.tag,
		).toBe('1.0-beta');
	});

	test('skips releases whose only jars failed or are gone, and repositories left with nothing', () => {
		const entries = buildSearch([
			record('a/broken', [{ tag: '1.0', prerelease: false, assets: [asset({ error: 'download answered 502' })] }]),
			record('b/mod', [
				{ tag: '2.0', prerelease: false, assets: [asset({ gone: '2026-10-23' })] },
				{ tag: '1.0', prerelease: false, assets: [asset()] },
			]),
		]);

		expect(entries.map(entry => `${entry.repo}@${entry.latest.tag}`)).toEqual(['b/mod@1.0']);
	});

	test('a repository its host no longer has is not listed', () => {
		const releases = [{ tag: '1.0', prerelease: false, assets: [asset()] }];

		expect(
			buildSearch([{ ...record('a/gone', releases), gone: '2026-10-25' }, record('b/mod', releases)]).map(
				entry => entry.repo,
			),
		).toEqual(['b/mod']);
	});

	test('a repository whose jars declare no mod is not listed', () => {
		const entries = buildSearch([
			record('a/installer', [{ tag: '1.0', prerelease: false, assets: [asset({ mods: [] })] }]),
			record('b/tool', [
				{ tag: '1.0', prerelease: false, assets: [asset({ mods: undefined, metadataError: 'bad json' })] },
			]),
		]);

		expect(entries).toEqual([]);
	});

	test('says when any release of a repository had an asset replaced', () => {
		const [entry] = buildSearch([
			record('a/mod', [{ tag: '1.0', prerelease: false, assets: [asset({ replaced: [{ id: 1, sha256: 'y' }] })] }]),
		]);

		expect(entry.replaced).toBe(true);
	});
});

describe('a fork', () => {
	const releases = [{ tag: '1.0', prerelease: false, assets: [asset()] }];

	test("names its original, with its author's support from the original's entry when the index lists it", () => {
		const entries = buildSearch([
			record('fork/mod', releases, { forkOf: 'Origin/Mod' }),
			record('origin/mod', releases, { funding: [{ platform: 'ko_fi', url: 'https://ko-fi.com/origin' }] }),
		]);

		expect(entries.find(entry => entry.repo === 'fork/mod').forkOf).toEqual({
			repo: 'Origin/Mod',
			listed: true,
			funding: [{ platform: 'ko_fi', url: 'https://ko-fi.com/origin', from: 'repository' }],
		});
		expect(entries.find(entry => entry.repo === 'origin/mod').forkOf).toBeUndefined();
	});

	test("takes the original's Modrinth links when the index does not list it, and names it alone when there are none", () => {
		const patreon = { platform: 'patreon', url: 'https://patreon.com/mcrcortex' };
		const [listed] = buildSearch(
			[record('drouarb/nvidium', releases, { forkOf: 'MCRcortex/nvidium' })],
			undefined,
			{},
			{
				'github:mcrcortex/nvidium': [patreon],
			},
		);
		const [bare] = buildSearch([record('a/fork', releases, { forkOf: 'b/original' })]);

		expect(listed.forkOf).toEqual({ repo: 'MCRcortex/nvidium', funding: [patreon] });
		expect(bare.forkOf).toEqual({ repo: 'b/original' });
	});
});

describe('discovery', () => {
	test('counts the downloads its hosts report for every jar read, and nothing for a host that reports none', () => {
		const [counted, uncounted] = buildSearch([
			record('a/counted', [
				{ tag: '2.0', prerelease: false, assets: [asset({ downloads: 30 })] },
				{ tag: '1.0', prerelease: false, assets: [asset({ downloads: 12, gone: '2026-10-01' })] },
			]),
			record('b/uncounted', [{ tag: '1.0', prerelease: false, assets: [asset()] }], { host: 'gitlab' }),
		]);

		expect(counted.downloads).toBe(42);
		expect(uncounted.downloads).toBeUndefined();
	});

	test('says which side its mods run on', () => {
		const side = environment =>
			buildSearch([
				record('a/mod', [
					{ tag: '1.0', prerelease: false, assets: [asset({ mods: [{ ...asset().mods[0], environment }] })] },
				]),
			])[0].environment;

		expect(side('client')).toBe('client');
		expect(side('server')).toBe('server');
		expect(side('*')).toBe('both');
		expect(side(undefined)).toBe('both');
	});

	test('counts the repositories that require its mod, and names those each needs, by the rule the client resolves them by', () => {
		const requiring = depends => ({
			tag: '1.0',
			prerelease: false,
			assets: [asset({ mods: [{ loader: 'fabric', id: `needs-${depends}`, depends: [depends, 'minecraft'] }] })],
		});
		const providing = id => ({
			tag: '1.0',
			prerelease: false,
			assets: [asset({ mods: [{ loader: 'fabric', id, name: id, depends: [] }] })],
		});
		const entries = buildSearch([
			record('real/sodium', [providing('sodium')], { stars: 500 }),
			record('copy/sodium', [providing('sodium')], { stars: 0 }),
			record('a/iris', [requiring('sodium')]),
			record('b/addon', [requiring('sodium')]),
			record('me/library', [providing('library')], { stars: 0 }),
			record('me/mod', [requiring('library')]),
			record('you/mod', [requiring('library')]),
		]);
		const usedBy = repo => entries.find(entry => entry.repo === repo).usedBy;

		expect(usedBy('real/sodium')).toBe(2);
		expect(usedBy('copy/sodium')).toBeUndefined();
		expect(usedBy('me/library')).toBe(1);
		expect(entries.find(entry => entry.repo === 'a/iris').needs).toEqual(['github:real/sodium']);
		expect(entries.find(entry => entry.repo === 'real/sodium').needs).toBeUndefined();
	});

	test('names what its mods need that no indexed repository can be trusted for, with its source when known', () => {
		const needing = [
			{
				tag: '1.0',
				prerelease: false,
				assets: [
					asset({ mods: [{ loader: 'fabric', id: 'filler', depends: ['litematica', 'malilib', 'minecraft'] }] }),
				],
			},
		];
		const [entry] = buildSearch([record('me/filler', needing)], undefined, { litematica: 'maruohon/litematica' });

		expect(entry.missing).toEqual([{ id: 'litematica', source: 'maruohon/litematica' }, { id: 'malilib' }]);
	});

	test('names the repositories its mods suggest, break and conflict with, as it names those they need', () => {
		const declaring = relations => [
			{
				tag: '1.0',
				prerelease: false,
				assets: [asset({ mods: [{ loader: 'fabric', id: 'mine', depends: [], ...relations }] })],
			},
		];
		const providing = id => [
			{ tag: '1.0', prerelease: false, assets: [asset({ mods: [{ loader: 'fabric', id, name: id, depends: [] }] })] },
		];
		const entries = buildSearch([
			record('me/mod', declaring({ suggests: ['jei', 'unknown'], breaks: ['optifine'], conflicts: ['old'] })),
			record('mezz/jei', providing('jei'), { stars: 900 }),
			record('sp/optifine', providing('optifine'), { stars: 900 }),
			record('a/old', providing('old'), { stars: 900 }),
		]);
		const mine = entries.find(entry => entry.repo === 'me/mod');

		expect(mine).toMatchObject({
			suggests: ['github:mezz/jei'],
			breaks: ['github:sp/optifine'],
			conflicts: ['github:a/old'],
		});
		expect(mine.needs).toBeUndefined();
		expect(entries.find(entry => entry.repo === 'mezz/jei').usedBy).toBeUndefined();
	});

	test("says when its mod has an established one's id or name, and says nothing otherwise", () => {
		const declaring = (id, name) => [
			{ tag: '1.0', prerelease: false, assets: [asset({ mods: [{ loader: 'fabric', id, name, depends: [] }] })] },
		];
		const entries = buildSearch([
			record('real/sodium', declaring('sodium', 'Sodium'), { stars: 500 }),
			record('copy/client', declaring('sodium', 'Sodium'), { stars: 0 }),
			record('own/mod', declaring('other', 'Other'), { stars: 0 }),
		]);
		const shares = repo => entries.find(entry => entry.repo === repo).shares;

		expect(shares('copy/client')).toBe('declares "sodium", as real/sodium does');
		expect(shares('own/mod')).toBe('');
		expect(shares('real/sodium')).toBe('');
		expect(entries.find(entry => entry.repo === 'real/sodium').author).toBe('');
	});

	test('names the established repository of the same owner that vouches for a new one', () => {
		const declaring = id => [
			{ tag: '1.0', prerelease: false, assets: [asset({ mods: [{ loader: 'fabric', id, name: id, depends: [] }] })] },
		];
		const entries = buildSearch([
			record('maker/famous', declaring('famous'), { stars: 900 }),
			record('maker/fresh', declaring('fresh'), { stars: 0 }),
			record('stranger/fresh', declaring('other'), { stars: 0 }),
		]);
		const author = repo => entries.find(entry => entry.repo === repo).author;

		expect(author('maker/fresh')).toBe('maker/famous');
		expect(author('stranger/fresh')).toBe('');
	});

	test('summarizes a repository that describes itself nowhere, by its jar unless a template wrote it, or its readme', () => {
		const describing = description => [
			{ tag: '1.0', prerelease: false, assets: [asset({ mods: [{ ...asset().mods[0], description }] })] },
		];
		const [described, jar, template, none] = buildSearch([
			record('a/described', describing('From the jar'), { description: 'Its own words' }),
			record('b/jar', describing('Ships you can walk on')),
			record('c/template', describing('This is an example description! Tell everyone what your mod is about!'), {
				readmeSummary: 'From the readme',
			}),
			record('d/none', describing(undefined)),
		]);

		expect(described.summary).toBeUndefined();
		expect(jar.summary).toEqual({ text: 'Ships you can walk on', from: 'jar' });
		expect(template.summary).toEqual({ text: 'From the readme', from: 'readme' });
		expect(none.summary).toBeUndefined();
	});

	test('lists how its author takes support, from FUNDING.yml and then its jars, each link once', () => {
		const [entry] = buildSearch([
			record(
				'a/mod',
				[
					{
						tag: '1.0',
						prerelease: false,
						assets: [
							asset({
								funding: [
									{ platform: 'ko_fi', url: 'https://ko-fi.com/a' },
									{ platform: 'github', url: 'https://github.com/sponsors/a' },
								],
							}),
						],
					},
				],
				{ funding: [{ platform: 'github', url: 'https://github.com/sponsors/a' }] },
			),
		]);

		expect(entry.funding).toEqual([
			{ platform: 'github', url: 'https://github.com/sponsors/a', from: 'repository' },
			{ platform: 'ko_fi', url: 'https://ko-fi.com/a', from: 'jar' },
		]);
		expect(
			buildSearch([record('b/none', [{ tag: '1.0', prerelease: false, assets: [asset()] }])])[0].funding,
		).toBeUndefined();
	});

	test("lists its Modrinth project's donation links after its own, matched to it in any case", () => {
		const donations = {
			'github:a/mod': [
				{ platform: 'github', url: 'https://github.com/sponsors/a' },
				{ platform: 'custom', url: 'https://example.com/tip' },
			],
		};
		const [entry] = buildSearch(
			[
				record('A/Mod', [{ tag: '1.0', prerelease: false, assets: [asset()] }], {
					funding: [{ platform: 'github', url: 'https://github.com/sponsors/a' }],
				}),
			],
			undefined,
			{},
			donations,
		);

		expect(entry.funding).toEqual([
			{ platform: 'github', url: 'https://github.com/sponsors/a', from: 'repository' },
			{ platform: 'custom', url: 'https://example.com/tip', from: 'modrinth' },
		]);
	});

	test('a manifest under a test or example directory does not make a repository a mod', () => {
		const items = [
			{ path: 'src/main/resources/fabric.mod.json', repository: { full_name: 'a/mod' } },
			{ path: 'src/test/resources/fabric.mod.json', repository: { full_name: 'b/launcher' } },
			{ path: 'scripts/fixtures/mod-install/fabric.mod.json', repository: { full_name: 'c/tool' } },
			{ path: 'examples/basic/src/main/resources/fabric.mod.json', repository: { full_name: 'd/library' } },
		];

		expect(reposFrom(items)).toEqual(['a/mod']);
	});
});

describe('clashes', () => {
	const release = mods => ({ tag: '1.0', prerelease: false, assets: [asset({ mods })] });
	const pandorical = version =>
		record(
			'me/pandorical',
			[release([{ loader: 'fabric', id: 'pandorical', name: 'Pandorical', version, depends: [] }])],
			{
				stars: 50,
			},
		);
	const addon = breaksVersions =>
		record('me/addon', [
			release([
				{
					loader: 'fabric',
					id: 'addon',
					name: 'Addon',
					depends: [],
					suggests: ['pandorical'],
					breaks: ['pandorical'],
					...(breaksVersions ? { breaksVersions } : {}),
				},
			]),
		]);
	const relationsOf = (...records) => {
		const found = buildSearch(records).find(entry => entry.repo === 'me/addon');

		return { suggests: found.suggests, breaks: found.breaks };
	};

	test('a break for the versions before the one released is no clash, and the mod still works with it', () => {
		expect(relationsOf(pandorical('15.26.0+mc26.3'), addon({ pandorical: '<15.0.0' }))).toEqual({
			suggests: ['github:me/pandorical'],
			breaks: undefined,
		});
	});

	test('a break whose range holds the version released, or every version, is one', () => {
		expect(relationsOf(pandorical('14.2.0'), addon({ pandorical: '<15.0.0' })).breaks).toEqual([
			'github:me/pandorical',
		]);
		expect(relationsOf(pandorical('15.26.0'), addon({ pandorical: '*' })).breaks).toEqual(['github:me/pandorical']);
		expect(relationsOf(pandorical('15.26.0'), addon()).breaks).toEqual(['github:me/pandorical']);
	});

	test('a range that cannot be read against the version released warns of nothing', () => {
		expect(holdsNow('<15.0.0', undefined)).toBe(false);
		expect(holdsNow('<15.0.0', 'not a version')).toBe(false);
		expect(holdsNow(undefined, undefined)).toBe(true);
	});
});

describe('the listing', () => {
	test('carries how many listed packs install each mod, a pack naming one twice counted once, and none where no pack does', async () => {
		const { withPackCounts } = await import('../src/search');
		const listing = [{ repo: 'a/sodium' }, { host: 'codeberg', repo: 'me/map' }, { repo: 'lone/mod' }];
		const packs = [
			{ matched: ['github:a/sodium', 'codeberg:me/map', 'github:a/sodium'] },
			{ matched: ['github:a/sodium'] },
			{},
		];

		expect(withPackCounts(listing, packs)).toEqual([
			{ repo: 'a/sodium', packs: 2 },
			{ host: 'codeberg', repo: 'me/map', packs: 1 },
			{ repo: 'lone/mod' },
		]);
	});
});
