import { describe, expect, test } from 'bun:test';

import { SCANNER_VERSION } from 'ender-launcher/scannerVersion';

import { answerOf, modLineOf, packLineOf, submitMod, submitPack, submitRescan } from '../src/submit';

const form = pack => `### Pack\n\n${pack}\n`;

describe('a submitted pack', () => {
	test('is named by a gist or a GitHub repository however it is written, and by nothing else', () => {
		const gist = '7e4eee2b11c998a93c0e3f661bb2a06c';

		for (const answer of [
			`gist:${gist}`,
			`https://gist.github.com/fatlard1993/${gist}`,
			`https://gist.github.com/${gist}/`,
		]) {
			expect(packLineOf(answer)).toBe(`gist:${gist}`);
		}

		for (const answer of [
			'p/pack',
			'gh:p/pack',
			'https://github.com/p/pack',
			'https://github.com/p/pack.git',
			' https://github.com/p/pack/#readme ',
		]) {
			expect(packLineOf(answer)).toBe('p/pack');
		}

		for (const answer of [
			'',
			'gist:xyz',
			'p',
			'p/pack/tree/main',
			'../..',
			'p/..',
			'https://gitlab.com/p/pack',
			'p/pack; rm -rf',
		]) {
			expect(packLineOf(answer)).toBeUndefined();
		}
	});

	test("is read from the issue form's answer, an unanswered field being none", () => {
		expect(answerOf(form('gh:p/pack'), 'Pack')).toBe('gh:p/pack');
		expect(answerOf(`${form('_No response_')}### Other\n\nx`, 'Pack')).toBeUndefined();
		expect(answerOf(undefined, 'Pack')).toBeUndefined();
	});

	test('that names no pack, or one holding none, is told why and left to be edited', async () => {
		const unread = await submitPack(form('not a pack'), { crawl: async () => undefined });

		expect(unread).toMatchObject({ listed: false });
		expect(unread.say).toStartWith('`not a pack` is not');

		const empty = await submitPack(form('p/empty'), { crawl: async () => undefined });

		expect(empty.listed).toBe(false);
		expect(empty.say).toStartWith('p/empty holds no pack');
	});

	test('is read as a player asked for it, so a CurseForge instance file in it counts as its pack', async () => {
		const asked = [];

		await submitPack(form('p/forged'), {
			crawl: async (line, options) => {
				asked.push(options.asked);
			},
			withheld: async () => new Map(),
		});

		expect(asked).toEqual([true]);
	});
});

describe('a submitted mod', () => {
	const form = answer => `### Mod\n\n${answer}\n`;

	test('is named by its link on a host the index crawls, or owner/repo for GitHub', () => {
		expect(modLineOf('https://github.com/you/your-mod/tree/main')).toBe('you/your-mod');
		expect(modLineOf('https://codeberg.org/you/mod')).toBe('codeberg:you/mod');
		expect(modLineOf('https://gitlab.com/group/sub/mod/-/releases')).toBe('gitlab:group/sub/mod');
		expect(modLineOf(' gh:you/mod.git ')).toBe('you/mod');
		expect(modLineOf('you/mod')).toBe('you/mod');
		expect(modLineOf('https://example.com/you/mod')).toBeUndefined();
		expect(modLineOf('you/..')).toBeUndefined();
		expect(modLineOf('just a name')).toBeUndefined();
	});

	test('is crawled, listed, and kept for every crawl after', async () => {
		const kept = [];
		const crawled = [];
		const result = await submitMod(form('https://github.com/You/Mod'), {
			crawlOne: async line => {
				crawled.push(line);

				return 0;
			},
			listed: async () => (crawled.length > 0 ? { host: 'github', repo: 'You/Mod' } : undefined),
			keep: async line => kept.push(line),
		});

		expect(result.listed).toBe(true);
		expect(result.say).toStartWith('Listed: https://fatlard1993.github.io/ender-index/mod/github/You/Mod');
		expect(crawled).toEqual(['You/Mod']);
		expect(kept).toEqual(['You/Mod']);
	});

	test('that has no jar is told why and not kept; one whose crawl failed says so', async () => {
		const kept = [];
		const bare = await submitMod(form('you/bare'), {
			crawlOne: async () => 0,
			listed: async () => undefined,
			keep: async line => kept.push(line),
		});
		const failed = await submitMod(form('you/mod'), { crawlOne: async () => 1, listed: async () => undefined });
		const unread = await submitMod(form('not a repo'), { crawlOne: async () => 0 });

		expect(bare).toMatchObject({ listed: false });
		expect(bare.say).toStartWith('you/bare has no release with a mod jar');
		expect(kept).toEqual([]);
		expect(failed).toMatchObject({ listed: false, failed: true });
		expect(unread.say).toStartWith('`not a repo` is not');
	});

	test('that opts out is told so, not that it has no jar, and not kept', async () => {
		const kept = [];
		const result = await submitMod(form('you/private'), {
			crawlOne: async () => 0,
			listed: async () => undefined,
			keep: async line => kept.push(line),
			optedOut: async line => line === 'you/private',
		});

		expect(result).toMatchObject({ listed: false });
		expect(result.say).toStartWith('you/private opts out of the index with the `ender-index-opt-out` topic');
		expect(kept).toEqual([]);
	});
});

describe('a mod the index lists already', () => {
	const form = answer => `### Mod\n\n${answer}\n`;
	const entry = { host: 'github', repo: 'You/Mod' };

	test('is crawled now when its host has a jar the index has not read, and says which release', async () => {
		const crawled = [];
		const result = await submitMod(form('you/mod'), {
			crawlOne: async line => (crawled.push(line), 0),
			listed: async () => entry,
			keep: async () => {},
			optedOut: async () => false,
			withheld: async () => new Map(),
			unread: async () => 'v1.1.19',
		});

		expect(crawled).toEqual(['you/mod']);
		expect(result).toMatchObject({ listed: true });
		expect(result.say).toStartWith('Read v1.1.19: https://fatlard1993.github.io/ender-index/mod/github/You/Mod');
	});

	test('is not crawled when the index has every jar on its newest release, and the issue is told so', async () => {
		const crawled = [];
		const asked = [];
		const result = await submitMod(form('you/mod'), {
			crawlOne: async line => (crawled.push(line), 0),
			listed: async () => entry,
			keep: async () => {},
			optedOut: async () => false,
			withheld: async () => new Map(),
			unread: async listing => (asked.push(listing), undefined),
		});

		expect(crawled).toEqual([]);
		expect(asked).toEqual([entry]);
		expect(result).toMatchObject({ listed: true });
		expect(result.say).toStartWith('Nothing new to read');
	});

	test('withheld is refused before its host is asked anything', async () => {
		const asked = [];
		const result = await submitMod(form('you/mod'), {
			crawlOne: async () => 0,
			listed: async () => entry,
			withheld: async () => new Map([['you/mod', 'a takedown']]),
			unread: async listing => (asked.push(listing), 'v2'),
		});

		expect(asked).toEqual([]);
		expect(result).toMatchObject({ listed: false });
	});
});

describe('a rescan', () => {
	const form = mod => `### Mod\n\n${mod}`;

	test('reads a listed mod again with the newest scanner, and says which', async () => {
		const crawled = [];
		const result = await submitRescan(form('https://github.com/You/Mod'), {
			crawlOne: async line => (crawled.push(line), 0),
			listed: async () => ({ host: 'github', repo: 'You/Mod' }),
		});

		expect(crawled).toEqual(['You/Mod']);
		expect(result).toMatchObject({ listed: true });
		expect(result.say).toStartWith(`Read again with scanner version ${SCANNER_VERSION}`);
	});

	test('refuses a mod the index does not list, and one that names no repository', async () => {
		const unlisted = await submitRescan(form('you/nothing'), {
			crawlOne: async () => 0,
			listed: async () => undefined,
		});
		const unread = await submitRescan(form('not a repo'), { crawlOne: async () => 0 });

		expect(unlisted.say).toBe('you/nothing is not in the index, so it has nothing to rescan.');
		expect(unread.say).toStartWith('`not a repo` is not');
	});
});

test("links a mod's and a pack's page by the path the site routes, as a gist pack too", async () => {
	const { modUrl, pageUrl } = await import('../src/submit');

	expect(modUrl({ repo: 'You/Mod' })).toBe('https://fatlard1993.github.io/ender-index/mod/github/You/Mod');
	expect(modUrl({ host: 'gitlab', repo: 'group/sub/mod' })).toBe(
		'https://fatlard1993.github.io/ender-index/mod/gitlab/group%2Fsub/mod',
	);
	expect(pageUrl({ host: 'github', repo: 'p/pack' })).toBe(
		'https://fatlard1993.github.io/ender-index/pack/github/p/pack',
	);
	expect(pageUrl({ host: 'gist', repo: 'me/a1db98319884288ad3d83a0db854291f' })).toBe(
		'https://fatlard1993.github.io/ender-index/pack/gist/me/a1db98319884288ad3d83a0db854291f',
	);
});
