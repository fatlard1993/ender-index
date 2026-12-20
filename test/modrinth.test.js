import { describe, expect, test } from 'bun:test';

import { currentLines, renamedLine } from '../src/crawl';
import { donationsOf, lineOf, publishedFor, renamedSources } from '../src/modrinth';

describe("a Modrinth project's source link", () => {
	test('names the repository it is in, on each host the index crawls', () => {
		expect(lineOf('https://github.com/CaffeineMC/lithium')).toBe('CaffeineMC/lithium');
		expect(lineOf('https://github.com/Bestsoft101/SmallMods/tree/fastminecart')).toBe('Bestsoft101/SmallMods');
		expect(lineOf('https://www.github.com/a/b.git')).toBe('a/b');
		expect(lineOf('https://codeberg.org/enjarai/do-a-barrel-roll')).toBe('codeberg:enjarai/do-a-barrel-roll');
		expect(lineOf('https://gitlab.com/group/sub/project/-/tree/main')).toBe('gitlab:group/sub/project');
	});

	test('names nothing for another host, a profile, or what is not a link', () => {
		expect(lineOf('https://bitbucket.org/a/b')).toBeUndefined();
		expect(lineOf('https://github.com/someone')).toBeUndefined();
		expect(lineOf('not a link')).toBeUndefined();
	});
});

describe("a Modrinth project's donation links", () => {
	const kofi = { platform: 'ko_fi', url: 'https://ko-fi.com/maker' };
	const patreon = { platform: 'patreon', url: 'https://www.patreon.com/maker' };

	test('are its own, or when it gives none, those its owner gives on their other projects, marked as theirs', () => {
		const donations = donationsOf([
			{ line: 'maker/funded', owner: 'u1', links: [kofi] },
			{ owner: 'u1', links: [patreon, kofi] },
			{ line: 'maker/bare', owner: 'u1', links: [] },
		]);

		expect(donations.get('maker/funded')).toEqual([kofi]);
		expect(donations.get('maker/bare')).toEqual([
			{ ...kofi, from: 'modrinth-author' },
			{ ...patreon, from: 'modrinth-author' },
		]);
	});

	test('are none for a project an organization owns, or whose owner gives none anywhere', () => {
		const donations = donationsOf([
			{ line: 'org/funded', links: [kofi] },
			{ line: 'org/bare', links: [] },
			{ line: 'quiet/bare', owner: 'u2', links: [] },
		]);

		expect(donations.has('org/bare')).toBe(false);
		expect(donations.has('quiet/bare')).toBe(false);
	});
});

describe('a renamed repository', () => {
	test('is named as its host now names it, through each rename, and a loop ends', () => {
		const renames = { 'a/old': 'a/older-new', 'a/older-new': 'a/new', 'b/x': 'b/y', 'b/y': 'b/x' };

		expect(renamedLine(renames, 'a/old')).toBe('a/new');
		expect(renamedLine(renames, 'c/same')).toBe('c/same');
		expect(renamedLine(renames, 'b/x')).toBe('b/y');
	});

	test('is crawled once, by its new name, however many lines still name it by an old one', () => {
		const renames = { 'un-nubivago/burning': 'NubivagoZero/burning', 'a/old': 'a/new' };

		expect(currentLines(['NubivagoZero/burning', 'a/old', 'un-nubivago/burning', 'c/same'], renames)).toEqual([
			'NubivagoZero/burning',
			'a/new',
			'c/same',
		]);
	});

	test("carries a Modrinth project's slug, id and donation links to its new name", () => {
		const renamed = line => renamedLine({ 'Fuzss/forgeconfigapiport': 'Fuzss/forge-config-api-port' }, line);
		const found = renamedSources(
			{
				sources: new Map([['forge-config-api-port', 'Fuzss/forgeconfigapiport']]),
				ids: new Map([['ohNO6lps', 'Fuzss/forgeconfigapiport']]),
				donations: new Map([['Fuzss/forgeconfigapiport', [{ platform: 'patreon', url: 'https://www.patreon.com/x' }]]]),
			},
			renamed,
		);

		expect(found.sources.get('forge-config-api-port')).toBe('Fuzss/forge-config-api-port');
		expect(found.ids.get('ohNO6lps')).toBe('Fuzss/forge-config-api-port');
		expect([...found.donations.keys()]).toEqual(['Fuzss/forge-config-api-port']);
	});

	test('says what a source is published for on Modrinth: the newest release, not a snapshot, and every loader of its projects', () => {
		expect(
			publishedFor([
				{ slug: 'sodium', game_versions: ['1.21.9', '1.21.11', '25w45a', '1.21.10-rc1'], loaders: ['fabric', 'quilt'] },
				{ slug: 'sodium-neo', game_versions: ['1.21.1'], loaders: ['neoforge', 'datapack'] },
			]),
		).toEqual({ slug: 'sodium', minecraft: '1.21.11', loaders: ['fabric', 'neoforge', 'quilt'] });
		expect(publishedFor([{ slug: 'x', game_versions: ['25w45a'], loaders: ['fabric'] }])).toBeUndefined();
	});

	test('carries what a source is published for to its new name', () => {
		const found = renamedSources(
			{
				sources: new Map(),
				ids: new Map(),
				donations: new Map(),
				published: new Map([['a/old', { slug: 'x', minecraft: '1.21.1', loaders: [] }]]),
			},
			line => (line === 'a/old' ? 'a/new' : line),
		);

		expect([...found.published.keys()]).toEqual(['a/new']);
	});
});
