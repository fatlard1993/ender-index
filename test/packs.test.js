import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, setSystemTime, spyOn, test } from 'bun:test';
import { packsFrom } from '../src/discover';

import { orphanedPacks, packRecordPath } from '../src/crawl';
import { RateLimited } from '../src/fetch';
import {
	MODRINTH_PACK_DOWNLOADS,
	buildPacks,
	crawlModrinthPack,
	crawlPack,
	describeCurseforge,
	describeMods,
	fileAt,
	gistPack,
	modrinthPackLines,
	packDemand,
	packPage,
	readsCurseForgeOf,
	zipEntryByRanges,
} from '../src/packs';

const entry = repo => ({ repo, host: 'github' });

const record = (repo, names) => ({ repo, host: 'github', releases: [{ assets: names.map(name => ({ name })) }] });

describe('the pack listing', () => {
	const entries = [entry('a/linked'), entry('b/named'), entry('c/filed'), entry('d/modrinth')];
	const records = [record('c/filed', ['filed-1.0.jar'])];
	const modrinthIds = { AANobbMI: 'd/modrinth', gone: 'z/not-indexed' };

	test('matches each mod by its link, its spec, its file name, and last its Modrinth project', () => {
		const [pack] = buildPacks(
			[
				{
					repo: 'p/pack',
					host: 'github',
					stars: 5,
					formats: {
						packwiz: {
							name: 'Pack',
							minecraft: '1.21.1',
							loader: 'fabric',
							mods: [
								{ file: 'x.jar', url: 'https://github.com/a/linked/releases/download/v1/x.jar' },
								{ file: 'filed-1.0.jar', url: 'https://example.invalid/filed-1.0.jar' },
								{ file: 'sodium.jar', modrinth: 'AANobbMI' },
								{ file: 'gone.jar', url: 'https://cdn.modrinth.com/data/gone/versions/1/gone.jar' },
								{ file: 'nobody.jar' },
							],
						},
					},
				},
			],
			entries,
			records,
			modrinthIds,
		);

		expect(pack).toMatchObject({
			name: 'Pack',
			count: 5,
			matched: ['github:a/linked', 'github:c/filed', 'github:d/modrinth'],
			install: 'ender import gh:p/pack',
			formats: ['packwiz'],
		});
	});

	test('shows four of its mods for a picture, those with an icon before those showing their owner', () => {
		const iconed = ['e/one', 'e/two'].map(repo => ({ ...entry(repo), icon: `${repo}.png` }));
		const [pack] = buildPacks(
			[
				{
					repo: 'p/pack',
					host: 'github',
					formats: { ender: { mods: ['gh:a/linked', 'gh:b/named', 'gh:c/filed', 'gh:e/one', 'gh:e/two'] } },
				},
			],
			[...entries, ...iconed],
			records,
		);

		expect(pack.faces).toEqual([
			{ host: 'github', repo: 'e/one', icon: 'e/one.png' },
			{ host: 'github', repo: 'e/two', icon: 'e/two.png' },
			{ host: 'github', repo: 'a/linked' },
			{ host: 'github', repo: 'b/named' },
		]);
	});

	test('says of each mod it has not got where its source and its jar are, and counts what comes from Modrinth or nowhere', () => {
		const [pack] = buildPacks(
			[
				{
					repo: 'p/pack',
					host: 'github',
					formats: {
						packwiz: {
							mods: [
								{ name: 'Sodium', file: 'sodium.jar', modrinth: 'AANobbMI' },
								{ name: 'Gone', file: 'gone.jar', modrinth: 'gone', title: 'Gone Mod', slug: 'gone-mod' },
								{ name: 'Elsewhere', file: 'e.jar', modrinth: 'el', source: 'https://git.sr.ht/~a/e' },
								{ name: 'Closed', file: 'c.jar', modrinth: 'cl' },
								{ name: 'Fresh', file: 'f.jar', url: 'https://github.com/q/fresh/releases/download/v1/f.jar' },
								{ name: 'Keyed', file: 'k.jar', curseforge: '238222' },
								{ name: 'Nowhere', file: 'n.jar' },
							],
						},
					},
				},
			],
			entries,
			records,
			modrinthIds,
		);

		expect(pack.mods).toEqual([
			{ name: 'Sodium', key: 'github:d/modrinth' },
			{
				name: 'Gone Mod',
				file: 'gone.jar',
				source: 'https://github.com/z/not-indexed',
				jar: 'modrinth',
				modrinth: 'gone-mod',
			},
			{ name: 'Elsewhere', file: 'e.jar', source: 'https://git.sr.ht/~a/e', jar: 'modrinth', modrinth: 'el' },
			{ name: 'Closed', file: 'c.jar', jar: 'modrinth', modrinth: 'cl' },
			{ name: 'Fresh', file: 'f.jar', source: 'https://github.com/q/fresh', jar: 'link' },
			{ name: 'Keyed', file: 'k.jar', jar: 'curseforge', curseforge: '238222' },
			{ name: 'Nowhere', file: 'n.jar', jar: 'none' },
		]);
		expect(pack).toMatchObject({ count: 7, fromModrinth: 3, fromCurseforge: 1, unsourced: 3, missing: 1 });
	});

	test("are told by Modrinth, by a mod's link or else its file's SHA-1, and left as named when Modrinth does not answer", async () => {
		const mods = [
			{ file: 'a.jar', url: 'https://cdn.modrinth.com/data/AAA/versions/1/a.jar' },
			{ file: 'b.jar', curseforge: '1', sha1: 'bbb' },
			{ file: 'c.jar', curseforge: '2', sha1: 'ccc' },
		];

		await describeMods(mods, {
			projectsByHash: async hashes => new Map(hashes.filter(hash => hash === 'bbb').map(hash => [hash, 'BBB'])),
			projectsById: async ids =>
				new Map(
					ids.map(id => [
						id,
						{
							slug: id.toLowerCase(),
							title: `${id} Mod`,
							...(id === 'AAA' ? { source: 'https://github.com/a/a' } : {}),
						},
					]),
				),
		});

		expect(mods).toEqual([
			{
				file: 'a.jar',
				url: 'https://cdn.modrinth.com/data/AAA/versions/1/a.jar',
				modrinth: 'AAA',
				slug: 'aaa',
				title: 'AAA Mod',
				source: 'https://github.com/a/a',
			},
			{ file: 'b.jar', curseforge: '1', sha1: 'bbb', modrinth: 'BBB', slug: 'bbb', title: 'BBB Mod' },
			{ file: 'c.jar', curseforge: '2', sha1: 'ccc' },
		]);

		const kept = [{ file: 'd.jar', sha1: 'ddd' }];

		await describeMods(kept, {
			projectsByHash: async () => {
				throw new Error('Modrinth 503');
			},
			projectsById: async () => new Map(),
		});
		expect(kept).toEqual([{ file: 'd.jar', sha1: 'ddd' }]);
	});

	test('are told by CurseForge where Modrinth has not got them, and left as named when CurseForge does not answer', async () => {
		const mods = [
			{ name: 'jei', file: 'jei.jar', curseforge: '238222' },
			{ name: 'Both', file: 'b.jar', curseforge: '1', modrinth: 'BBB', title: 'Both Mod' },
			{ name: 'Sourced', file: 's.jar', curseforge: '2', source: 'https://github.com/own/s' },
		];
		const asked = [];

		await describeCurseforge(mods, {
			projectsById: async ids => {
				asked.push(...ids);

				return new Map([
					[
						'238222',
						{
							title: 'Just Enough Items',
							summary: 'View items and recipes',
							icon: 'https://media.forgecdn.net/jei.png',
							source: 'https://github.com/mezz/JustEnoughItems',
						},
					],
					['2', { title: 'Sourced', source: 'https://github.com/other/s' }],
				]);
			},
		});

		expect(asked).toEqual(['238222', '2']);
		expect(mods).toEqual([
			{
				name: 'jei',
				file: 'jei.jar',
				curseforge: '238222',
				title: 'Just Enough Items',
				summary: 'View items and recipes',
				icon: 'https://media.forgecdn.net/jei.png',
				source: 'https://github.com/mezz/JustEnoughItems',
			},
			{ name: 'Both', file: 'b.jar', curseforge: '1', modrinth: 'BBB', title: 'Both Mod' },
			{ name: 'Sourced', file: 's.jar', curseforge: '2', source: 'https://github.com/own/s', title: 'Sourced' },
		]);

		const kept = [{ name: 'k', curseforge: '3' }];

		await describeCurseforge(kept, {
			projectsById: async () => {
				throw new Error('CurseForge 503');
			},
		});
		expect(kept).toEqual([{ name: 'k', curseforge: '3' }]);
	});

	test("shows what CurseForge said of a mod on its pack's page, and nothing of it for one Modrinth has", () => {
		const [pack] = buildPacks(
			[
				{
					repo: 'p/cf',
					host: 'github',
					formats: {
						packwiz: {
							mods: [
								{
									name: 'jei',
									file: 'jei.jar',
									curseforge: '238222',
									title: 'Just Enough Items',
									summary: 'View items and recipes',
									icon: 'https://media.forgecdn.net/jei.png',
								},
								{
									name: 'Look',
									file: 'l.zip',
									kind: 'resourcepacks',
									curseforge: '9',
									icon: 'https://media.forgecdn.net/l.png',
								},
								{
									name: 'On both',
									file: 'o.jar',
									curseforge: '4',
									modrinth: 'oo',
									icon: 'https://media.forgecdn.net/o.png',
								},
							],
						},
					},
				},
			],
			entries,
			records,
		);

		expect(pack.mods[0]).toEqual({
			name: 'Just Enough Items',
			file: 'jei.jar',
			jar: 'curseforge',
			curseforge: '238222',
			summary: 'View items and recipes',
			icon: 'https://media.forgecdn.net/jei.png',
		});
		expect(pack.mods[1]).not.toHaveProperty('icon');
		expect(pack.extras).toEqual([
			{
				kind: 'resourcepacks',
				name: 'Look',
				jar: 'curseforge',
				curseforge: '9',
				icon: 'https://media.forgecdn.net/l.png',
			},
		]);
	});

	test('counts the packs using each repository, once a pack however often it names it, for the crawl to read first', () => {
		const demand = packDemand(
			[
				{
					formats: {
						packwiz: { mods: [{ modrinth: 'gone' }, { url: 'https://cdn.modrinth.com/data/gone/versions/1/g.jar' }] },
					},
				},
				{
					formats: {
						mrpack: { mods: [{ url: 'https://github.com/q/fresh/releases/download/v1/f.jar' }, { modrinth: 'gone' }] },
					},
				},
				{ formats: { packwiz: { mods: [{ source: 'https://codeberg.org/o/m' }] } } },
			],
			modrinthIds,
		);

		expect([...demand]).toEqual([
			['z/not-indexed', 2],
			['q/fresh', 1],
			['codeberg:o/m', 1],
		]);
	});

	test("is told by a pack's ender pack before its packwiz one, and by its .mrpack last, installed by its link", () => {
		const both = buildPacks(
			[
				{
					repo: 'p/both',
					host: 'github',
					formats: {
						mrpack: { name: 'Released', mods: [], url: 'https://github.com/p/both/releases/download/v1/p.mrpack' },
						ender: { name: 'Ender', minecraft: '26.3', loader: 'fabric', mods: [{ spec: 'gh:b/named' }] },
					},
				},
				{
					repo: 'p/released',
					host: 'github',
					formats: {
						mrpack: { name: 'Released', mods: [], url: 'https://github.com/p/released/releases/download/v1/r.mrpack' },
					},
				},
			],
			entries,
			records,
		);

		expect(both[0]).toMatchObject({ name: 'Ender', matched: ['github:b/named'], install: 'ender import gh:p/both' });
		expect(both[1].install).toBe('ender import https://github.com/p/released/releases/download/v1/r.mrpack');
	});

	test('keeps what a pack carries beside its mods: its byline, pins, servers, resource and shader packs, and optional entries', () => {
		const [ender, wiz, released] = buildPacks(
			[
				{
					repo: 'p/ender',
					host: 'github',
					stars: 3,
					formats: {
						ender: {
							name: 'House',
							version: '3',
							author: 'Ada',
							minecraft: '26.3',
							loader: 'fabric',
							loaderVersion: '0.20.1',
							memory: 6144,
							mods: [
								{ spec: 'gh:b/named' },
								{ spec: 'mr:zoomify', optional: true, description: 'Zoom with C', chosen: true },
								{ spec: 'cf:jei@4712' },
							],
							resourcepacks: [
								{ source: 'modrinth', id: 'faithful-32x', optional: true },
								{ source: 'curseforge', id: 'stay-true' },
							],
							shaderpacks: [{ source: 'url', url: 'https://example.com/s.zip' }],
							servers: [{ name: 'Ours', address: 'play.example.com' }],
						},
					},
				},
				{
					repo: 'p/wiz',
					host: 'github',
					stars: 2,
					formats: {
						packwiz: {
							name: 'Wiz',
							minecraft: '26.3',
							loader: 'fabric',
							loaderVersion: '0.20.0',
							mods: [
								{ name: 'Minimap', file: 'map.jar', optional: true, default: true },
								{ name: 'Faithful', file: 'f.zip', kind: 'resourcepacks', modrinth: 'faithful-32x' },
							],
						},
					},
				},
				{
					repo: 'p/released',
					host: 'github',
					stars: 1,
					formats: {
						mrpack: {
							name: 'Released',
							url: 'https://github.com/p/released/releases/download/v1/r.mrpack',
							mods: [{ file: 'a.jar' }, { file: 'Look.zip', kind: 'resourcepacks', optional: true }],
						},
					},
				},
			],
			entries,
			records,
		);

		expect(ender).toMatchObject({ version: '3', author: 'Ada', loaderVersion: '0.20.1', memory: 6144, count: 3 });
		expect(ender.servers).toEqual([{ name: 'Ours', address: 'play.example.com' }]);
		expect(ender.mods[1]).toMatchObject({
			name: 'mr:zoomify',
			jar: 'modrinth',
			modrinth: 'zoomify',
			optional: true,
			description: 'Zoom with C',
			default: true,
		});
		expect(ender.mods[2]).toEqual({ name: 'cf:jei@4712', jar: 'curseforge', curseforge: 'jei' });
		expect(ender.extras).toEqual([
			{ kind: 'resourcepacks', name: 'faithful-32x', jar: 'modrinth', modrinth: 'faithful-32x', optional: true },
			{ kind: 'resourcepacks', name: 'stay-true', jar: 'curseforge', curseforge: 'stay-true' },
			{ kind: 'shaderpacks', name: 'https://example.com/s.zip', jar: 'link' },
		]);
		expect(wiz).toMatchObject({ loaderVersion: '0.20.0', count: 1 });
		expect(wiz.mods[0]).toMatchObject({ name: 'Minimap', optional: true, default: true });
		expect(wiz.extras).toEqual([
			{ kind: 'resourcepacks', name: 'Faithful', jar: 'modrinth', modrinth: 'faithful-32x' },
		]);
		expect(released.count).toBe(1);
		expect(released.extras).toEqual([{ kind: 'resourcepacks', name: 'Look.zip', jar: 'none', optional: true }]);
	});

	test('reads an ender pack published to a gist, installed and paged by the gist, not by a repository', async () => {
		const pack = { name: 'Gisted', minecraft: '26.3', loader: 'fabric', mods: ['gh:b/named'] };
		const body = {
			id: 'abc123',
			owner: { login: 'p' },
			description: 'ender pack: Gisted',
			updated_at: '2026-10-28T00:00:00Z',
			files: { 'ender.pack.json': { truncated: true, raw_url: 'https://gist.example/raw' } },
		};
		const read = async url => (url === 'https://gist.example/raw' ? JSON.stringify(pack) : '');
		const recorded = await gistPack(body, { read });

		setSystemTime(new Date('2026-11-06T00:00:00Z'));

		try {
			expect(await gistPack(body, { read })).toEqual(recorded);
		} finally {
			setSystemTime();
		}

		expect(await gistPack({ ...body, files: { 'notes.md': { content: '' } } })).toBeUndefined();
		expect(recorded).toMatchObject({ repo: 'p/abc123', host: 'gist' });
		expect(recorded).not.toHaveProperty('stars');
		expect(recorded.description).toBeUndefined();
		expect((await gistPack({ ...body, description: 'Our server' }, { read })).description).toBe('Our server');

		const [listed] = buildPacks([recorded], entries, records);

		expect(listed).toMatchObject({ name: 'Gisted', matched: ['github:b/named'], install: 'ender import gist:abc123' });
		expect(packPage(listed)).toBe('gist/p/abc123');
		expect(packPage({ host: 'github', repo: 'p/abc123' })).toBe('p/abc123');
	});

	test('takes from code search only the repositories whose pack file is at their root', () => {
		expect(
			packsFrom([
				{ path: 'pack.toml', repository: { full_name: 'a/root' } },
				{ path: 'Packwiz/26.3/pack.toml', repository: { full_name: 'b/nested' } },
			]),
		).toEqual(['a/root']);
	});
});

test("a pack's file GitHub answers 429 for is its rate limit, set aside rather than failed", async () => {
	const answering = status => async () => new Response(status === 200 ? 'x' : null, { status });

	await expect(fileAt('a/b', 'pack.toml', { fetching: answering(429) })).rejects.toBeInstanceOf(RateLimited);
	await expect(fileAt('a/b', 'pack.toml', { fetching: answering(500) })).rejects.toThrow('pack.toml answered 500');
	expect(await fileAt('a/b', 'pack.toml', { fetching: answering(404) })).toBeUndefined();
	expect(await fileAt('a/b', 'pack.toml', { fetching: answering(200) })).toBe('x');
});

describe('a .mrpack on a host that serves ranges', () => {
	test('gives its index without the rest of the archive being read', async () => {
		const directory = await mkdtemp(join(tmpdir(), 'ender-mrpack-'));

		try {
			const index = JSON.stringify({ name: 'Big', files: [{ path: 'mods/a.jar' }] });

			await writeFile(join(directory, 'modrinth.index.json'), index);
			await writeFile(join(directory, 'world.bin'), randomBytes(3 * 1024 * 1024));
			Bun.spawnSync(['zip', '-q', '-9', 'pack.mrpack', 'world.bin', 'modrinth.index.json'], { cwd: directory });

			const bytes = new Uint8Array(await Bun.file(join(directory, 'pack.mrpack')).arrayBuffer());
			let read = 0;
			const entry = await zipEntryByRanges('pack', bytes.length, 'modrinth.index.json', {
				read: async (url, from, to) => {
					read += to - from + 1;

					return bytes.slice(from, to + 1);
				},
			});

			expect(new TextDecoder().decode(entry)).toBe(index);
			expect(read).toBeLessThan(bytes.length / 4);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});
});

test('a pack repository gone from GitHub has no pack, so its record is dropped rather than the crawl failing', async () => {
	const gone = async name => {
		throw Object.assign(new Error(`GitHub 404 for /repos/${name}`), { status: 404 });
	};

	expect(await crawlPack('gone/pack', { scratch: tmpdir(), repository: gone })).toBeUndefined();
});

describe('a pack read again', () => {
	const PUSHED = '2026-10-01T00:00:00Z';
	const packwiz = {
		name: 'Kept',
		minecraft: '1.21.1',
		loader: 'fabric',
		mods: [{ name: 'Sodium', file: 'sodium.jar' }],
	};
	const recorded = { repo: 'a/pack', pushed: PUSHED, formats: { packwiz } };
	const quiet = { projectsByHash: async () => new Map(), projectsById: async () => new Map() };
	const crawling = (pushed, read) =>
		crawlPack('a/pack', {
			recorded,
			scratch: tmpdir(),
			modrinth: quiet,
			repository: async () => ({ full_name: 'a/pack', pushed_at: pushed }),
			releases: async () => [],
			read,
		});

	test('keeps what its head said while it has not been pushed to, reading none of its files', async () => {
		const read = async path => {
			throw new Error(`read ${path}`);
		};

		expect((await crawling(PUSHED, read)).formats).toEqual({ packwiz });
	});

	test('is recorded the same whenever it is read, so an unchanged pack leaves its file as it was', async () => {
		const read = async path => {
			throw new Error(`read ${path}`);
		};
		const first = await crawling(PUSHED, read);

		setSystemTime(new Date('2026-12-25T00:00:00Z'));

		try {
			expect(await crawling(PUSHED, read)).toEqual(first);
		} finally {
			setSystemTime();
		}
	});

	test('reads its head again once it has been pushed to', async () => {
		const asked = [];
		const read = async (name, path) => {
			asked.push(path);
		};

		expect(await crawling('2026-10-29T00:00:00Z', read)).toBeUndefined();
		expect(asked).toContain('pack.toml');
	});

	test('lists no mod for a metafile that names no file, as an empty one in its index', async () => {
		const files = {
			'pack.toml': 'name = "Greg"\n[index]\nfile = "index.toml"\n[versions]\nminecraft = "1.20.1"\nforge = "47.3.0"\n',
			'index.toml':
				'[[files]]\nfile = "mods/sodium.pw.toml"\nmetafile = true\n[[files]]\nfile = "mods/empty.pw.toml"\nmetafile = true\n',
			'mods/sodium.pw.toml': 'name = "Sodium"\nfilename = "sodium.jar"\n',
			'mods/empty.pw.toml': '',
		};
		const read = async (name, path) => files[path];

		expect((await crawling('2026-10-29T00:00:00Z', read)).formats.packwiz.mods).toEqual([
			{ name: 'Sodium', file: 'sodium.jar' },
		]);
	});

	test('is read for what else it has when a file its author wrote does not parse, rather than failing the crawl', async () => {
		const files = {
			'ender.pack.json': JSON.stringify({ minecraft: '1.21.1', loader: 'fabric', mods: ['sodium'] }),
			'pack.toml': 'name = "No versions"\n',
		};
		const read = async (name, path) => files[path];

		expect((await crawling('2026-10-29T00:00:00Z', read)).formats).toEqual({
			ender: { format: 1, minecraft: '1.21.1', loader: 'fabric', mods: [{ spec: 'sodium' }] },
		});
	});
});

describe('a CurseForge instance kept in a repository', () => {
	const instance = JSON.stringify({
		name: 'All of Fabric 7',
		gameVersion: '1.20.1',
		baseModLoader: { type: 4, forgeVersion: '0.16.0' },
		installedAddons: [
			{
				addonID: 790626,
				name: 'ModernFix',
				categoryClassID: 6,
				installedFile: { id: 5676012, fileName: 'modernfix.jar', hashes: [{ type: 1, value: 'CD9D' }] },
			},
			{
				addonID: 457570,
				name: 'Faithful',
				categoryClassID: 12,
				fileNameOnDisk: 'faithful.zip.disabled',
				installedFile: { id: 5100000, fileName: 'faithful.zip', hashes: [] },
			},
		],
	});
	const quiet = { projectsByHash: async () => new Map(), projectsById: async () => new Map() };
	const crawling = ({ topics = [], asked, files = { 'minecraftinstance.json': instance } } = {}) => {
		const asks = [];
		const read = async (name, path) => {
			asks.push(path);

			return files[path];
		};

		return {
			asks,
			pack: crawlPack('team/aof7', {
				scratch: tmpdir(),
				modrinth: quiet,
				repository: async () => ({ full_name: 'team/aof7', pushed_at: '2026-10-01T00:00:00Z', topics }),
				releases: async () => [],
				read,
				asked,
			}),
		};
	};

	test('is read only for a repository a player listed or whose topics call it a modpack', () => {
		expect(readsCurseForgeOf({ topics: [] })).toBe(false);
		expect(readsCurseForgeOf({ topics: ['minecraft'] })).toBe(false);
		expect(readsCurseForgeOf({ topics: ['minecraft-modpack'] })).toBe(true);
		expect(readsCurseForgeOf({ topics: [] }, { asked: true })).toBe(true);
		expect(readsCurseForgeOf({})).toBe(false);
	});

	test('is read for a repository whose name or description calls it a modpack, and not one only its owner does', () => {
		expect(readsCurseForgeOf({ full_name: 'team/aof7', description: 'Modpack containing the best of Fabric' })).toBe(
			true,
		);
		expect(readsCurseForgeOf({ full_name: 'me/my-modpack', description: null })).toBe(true);
		expect(readsCurseForgeOf({ full_name: 'modpack-team/aof7', description: 'Fabric on 1.20' })).toBe(false);
		expect(readsCurseForgeOf({ full_name: 'me/minecraft', description: 'my game folder' })).toBe(false);
	});

	test('becomes its mods, resource and shader packs by CurseForge project, with the sha1 Modrinth is asked by', async () => {
		const { pack } = crawling({ topics: ['minecraft-modpack'] });

		expect((await pack).formats).toEqual({
			'curseforge-instance': {
				name: 'All of Fabric 7',
				minecraft: '1.20.1',
				loader: 'fabric',
				loaderVersion: '0.16.0',
				mods: [
					{ name: 'ModernFix', file: 'modernfix.jar', curseforge: '790626', sha1: 'cd9d' },
					{ name: 'Faithful', file: 'faithful.zip', kind: 'resourcepacks', optional: true, curseforge: '457570' },
				],
			},
		});
	});

	test('is read for a repository a player listed, whatever its topics', async () => {
		const { pack } = crawling({ asked: true });

		expect(Object.keys((await pack).formats)).toEqual(['curseforge-instance']);
	});

	test('is never asked for in a repository discovery found by name alone', async () => {
		const { asks, pack } = crawling();

		expect(await pack).toBeUndefined();
		expect(asks).not.toContain('minecraftinstance.json');
		expect(asks).not.toContain('manifest.json');
	});

	test("beside a CurseForge manifest, is read with it, the manifest's files each by CurseForge project", async () => {
		const manifest = JSON.stringify({
			manifestType: 'minecraftModpack',
			name: 'All of Fabric 7',
			version: '3.4.1',
			author: 'AOF',
			minecraft: { version: '1.20.1', modLoaders: [{ id: 'fabric-0.16.0', primary: true }] },
			files: [
				{ projectID: 790626, fileID: 5676012, required: true },
				{ projectID: 331936, fileID: 5000000, required: false },
			],
			overrides: 'overrides',
		});
		const { pack } = crawling({
			asked: true,
			files: { 'minecraftinstance.json': instance, 'manifest.json': manifest },
		});

		const { formats } = await pack;

		expect(Object.keys(formats)).toEqual(['curseforge-instance', 'curseforge']);
		expect(formats.curseforge).toEqual({
			name: 'All of Fabric 7',
			version: '3.4.1',
			author: 'AOF',
			minecraft: '1.20.1',
			loader: 'fabric',
			loaderVersion: '0.16.0',
			mods: [{ curseforge: '790626' }, { curseforge: '331936', optional: true }],
		});
	});

	test("a web app's manifest.json is no pack, and no fault of the repository's", async () => {
		const errors = spyOn(console, 'error').mockImplementation(() => {});
		const { pack } = crawling({
			asked: true,
			files: { 'manifest.json': JSON.stringify({ name: 'Site', start_url: '/', icons: [] }) },
		});

		expect(await pack).toBeUndefined();
		expect(errors).not.toHaveBeenCalled();
		errors.mockRestore();
	});

	test('is listed after every other format a pack has, and installed from its repository', () => {
		const format = { name: 'AOF7', minecraft: '1.20.1', loader: 'fabric', mods: [] };
		const [alone, beside] = buildPacks(
			[
				{ repo: 'team/aof7', host: 'github', formats: { 'curseforge-instance': format } },
				{
					repo: 'team/both',
					host: 'github',
					formats: {
						'curseforge-instance': format,
						packwiz: { name: 'Wiz', minecraft: '1.20.1', loader: 'fabric', mods: [] },
					},
				},
			],
			[],
			[],
		);

		expect(alone).toMatchObject({ name: 'AOF7', install: 'ender import gh:team/aof7' });
		expect(beside.name).toBe('Wiz');
	});

	test('a CurseForge manifest is listed after its instance file, which tells each file more, and installed from its repository', () => {
		const instanceFormat = { name: 'Instance', minecraft: '1.20.1', loader: 'fabric', mods: [] };
		const manifestFormat = { name: 'Manifest', minecraft: '1.20.1', loader: 'fabric', mods: [] };
		const [both, alone] = buildPacks(
			[
				{
					repo: 'team/both',
					host: 'github',
					formats: { curseforge: manifestFormat, 'curseforge-instance': instanceFormat },
				},
				{ repo: 'team/manifest', host: 'github', formats: { curseforge: manifestFormat } },
			],
			[],
			[],
		);

		expect(both.name).toBe('Instance');
		expect(alone).toMatchObject({ name: 'Manifest', install: 'ender import gh:team/manifest' });
	});
});

describe('pack records no list names', () => {
	test('are a repository dropped from every list, and a record spelled in another case than the line kept', () => {
		const files = ['p/a/Storm.json', 'p/a/storm.json', 'p/b/Gone.json', 'p/c/Kept.json', 'p/gist/abc.json'];

		expect(orphanedPacks(files, ['p/a/Storm.json', 'p/c/Kept.json', 'p/gist/abc.json'])).toEqual([
			'p/a/storm.json',
			'p/b/Gone.json',
		]);
	});

	test("keep the listed line's own file on a disk that does not tell case apart, where it reads back in another case", () => {
		expect(orphanedPacks(['p/a/storm.json'], ['p/a/Storm.json'])).toEqual([]);
	});
});

describe('a modpack listed from Modrinth itself', () => {
	const quiet = { projectsByHash: async () => new Map(), projectsById: async () => new Map() };
	const mrpack = {
		name: 'Cobbled',
		minecraft: '1.21.1',
		loader: 'fabric',
		tag: '2.0',
		asset: 'version-2',
		url: 'https://cdn.modrinth.com/data/P/versions/2/cobbled.mrpack',
		shape: 2,
		mods: [{ file: 'sodium.jar', url: 'https://cdn.modrinth.com/data/AANobbMI/versions/x/sodium.jar' }],
	};
	const project = (extra = {}) => ({
		slug: 'cobbled',
		description: 'Pokemon and more',
		downloads: 50_000,
		updated: '2026-11-01T00:00:00Z',
		icon_url: 'https://cdn.modrinth.com/data/P/icon.png',
		source_url: 'https://github.com/maker/cobbled',
		...extra,
	});
	const crawling = (options = {}) =>
		crawlModrinthPack('modrinth:maker/cobbled', {
			scratch: tmpdir(),
			modrinth: quiet,
			curseforge: { projectsById: async () => new Map() },
			project: project(),
			versions: async () => {
				throw new Error('asked for its versions');
			},
			...options,
		});

	test('is each modpack downloaded often enough, by its author and slug, whatever source it links', () => {
		expect(
			modrinthPackLines([
				{ slug: 'big', author: 'maker', downloads: MODRINTH_PACK_DOWNLOADS, line: 'maker/big' },
				{ slug: 'small', author: 'maker', downloads: MODRINTH_PACK_DOWNLOADS - 1 },
				{ slug: 'odd slug', author: 'maker', downloads: MODRINTH_PACK_DOWNLOADS },
				{ slug: 'linked', author: 'team', downloads: 1e6, line: 'codeberg:team/linked' },
			]),
		).toEqual(['modrinth:maker/big', 'modrinth:team/linked']);
	});

	test('is kept as recorded without asking for its versions while Modrinth has not updated it', async () => {
		const recorded = { repo: 'maker/cobbled', host: 'modrinth', pushed: project().updated, formats: { mrpack } };

		expect(await crawling({ recorded })).toEqual({
			repo: 'maker/cobbled',
			host: 'modrinth',
			description: 'Pokemon and more',
			downloads: 50_000,
			pushed: '2026-11-01T00:00:00Z',
			picture: 'https://cdn.modrinth.com/data/P/icon.png',
			source: 'maker/cobbled',
			formats: { mrpack },
		});
	});

	test('takes the newest version carrying a .mrpack once updated, keeping a file already read', async () => {
		const asked = [];
		const pack = await crawling({
			recorded: { pushed: '2026-01-01T00:00:00Z', formats: { mrpack } },
			project: project({ updated: '2026-11-20T00:00:00Z' }),
			versions: async slug => {
				asked.push(slug);

				return [
					{ id: 'version-3', files: [{ filename: 'cobbled-server.zip', primary: true }] },
					{
						id: 'version-2',
						version_number: '2.0',
						files: [{ filename: 'cobbled.mrpack', primary: true, size: 10, url: mrpack.url }],
					},
				];
			},
		});

		expect(asked).toEqual(['cobbled']);
		expect(pack.pushed).toBe('2026-11-20T00:00:00Z');
		expect(pack.formats.mrpack).toBe(mrpack);
	});

	test('is said by name and not a failed crawl when its .mrpack does not open, keeping what was read before', async () => {
		const server = Bun.serve({
			port: 0,
			fetch: request =>
				new URL(request.url).pathname === '/gone.mrpack'
					? new Response('', { status: 404 })
					: new Response('not a zip at all'),
		});
		const said = spyOn(console, 'error').mockImplementation(() => {});
		const upload = file => async () => [
			{
				id: 'version-3',
				version_number: '3.0',
				files: [{ filename: 'cobbled.mrpack', primary: true, size: 16, url: `${server.url}${file}` }],
			},
		];
		const updated = project({ updated: '2026-11-20T00:00:00Z' });

		try {
			expect(await crawling({ project: updated, versions: upload('corrupt.mrpack') })).toBeUndefined();
			expect(said.mock.calls.flat().join('\n')).toContain(
				'unread  modrinth:maker/cobbled .mrpack :: cobbled.mrpack does not open',
			);

			const kept = await crawling({
				recorded: { pushed: '2026-01-01T00:00:00Z', formats: { mrpack } },
				project: updated,
				versions: upload('corrupt.mrpack'),
			});

			expect(kept.formats.mrpack).toBe(mrpack);
			expect(kept.pushed).toBe('2026-11-20T00:00:00Z');
			await expect(crawling({ project: updated, versions: upload('gone.mrpack') })).rejects.toThrow('answered 404');
		} finally {
			said.mockRestore();
			server.stop(true);
		}
	});

	test('is gone once Modrinth no longer has it, or no version carries a .mrpack', async () => {
		expect(await crawling({ project: undefined })).toBeUndefined();
		expect(
			await crawling({ project: project({ updated: 'later' }), versions: async () => [{ id: 'v', files: [] }] }),
		).toBeUndefined();
	});

	test('is listed as from Modrinth and installed from its .mrpack, unless its source is a pack listed from there', () => {
		const modrinthPack = {
			repo: 'maker/cobbled',
			host: 'modrinth',
			downloads: 50_000,
			picture: 'https://cdn.modrinth.com/data/P/icon.png',
			source: 'maker/cobbled',
			formats: { mrpack },
		};
		const [listed] = buildPacks([modrinthPack], [], []);

		expect(listed).toMatchObject({
			host: 'modrinth',
			repo: 'maker/cobbled',
			downloads: 50_000,
			picture: 'https://cdn.modrinth.com/data/P/icon.png',
			install: `ender import ${mrpack.url}`,
		});
		expect(packPage(listed)).toBe('modrinth.com/maker/cobbled');
		expect(packRecordPath('modrinth:maker/cobbled')).toEndWith('packs/modrinth.com/maker/cobbled.json');

		const fromSource = { repo: 'Maker/Cobbled', host: 'github', stars: 3, formats: { mrpack } };

		expect(buildPacks([modrinthPack, fromSource], [], []).map(pack => pack.host)).toEqual(['github']);
	});
});
