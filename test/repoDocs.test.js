import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

let restore;
let docsOf;
let listingWait;
let docFolders;
let listDocs;
let MOST_PAGES;
let pageFetch;
let docContents;
let docRoute;
let docAt;
let wordsOf;
let linkedRepository;

beforeAll(async () => {
	restore = browser();
	pageFetch = globalThis.fetch;
	({ docsOf, docFolders, listDocs, listingWait, MOST_PAGES, docContents, docRoute, docAt, wordsOf, linkedRepository } =
		await import('../client/repoDocs'));
});

afterAll(() => {
	globalThis.fetch = pageFetch;
	restore();
});

afterEach(() => sessionStorage.clear());

const paths = [
	'README.md',
	'CHANGELOG.md',
	'LICENSE.md',
	'LICENSE-MIT.markdown',
	'COPYING.md',
	'CONTRIBUTING.md',
	'.github/ISSUE_TEMPLATE/bug.md',
	'.github/FUNDING.md',
	'node_modules/marked/README.md',
	'build/docs/generated.md',
	'common/build/out.md',
	'vendor/lib/README.md',
	'src/generated/resources/notes.md',
	'docs/usage.md',
	'docs/Commands.markdown',
	'docs/config/server.md',
	'docs/README.md',
	'common/README.md',
	'src/main/java/Thing.java',
	'docs/picture.png',
	'api/notes.MD',
];

describe("a repository's documents", () => {
	test("leave out what is written for working on the code, not for the mod's players, wherever it is", () => {
		expect(
			docsOf(
				[
					'DEVELOPMENT.md',
					'CONTRIBUTING.md',
					'CLAUDE.md',
					'AGENTS.md',
					'GEMINI.md',
					'HACKING.md',
					'docs/Developing.md',
					'common/CLAUDE.md',
					'docs/usage.md',
					'CHANGELOG.md',
				],
				'README.md',
			),
		).toEqual(['docs/usage.md', 'CHANGELOG.md']);
	});

	test('are its markdown besides the readme, with no licence, nothing hidden, built, vendored or generated, docs first', () => {
		expect(docsOf(paths, 'README.md')).toEqual([
			'docs/README.md',
			'docs/Commands.markdown',
			'docs/usage.md',
			'docs/config/server.md',
			'CHANGELOG.md',
			'api/notes.MD',
			'common/README.md',
		]);
	});

	test('leave out the readme the page shows, wherever it is, and the root one when the crawl kept no path', () => {
		expect(docsOf(['docs/README.md', 'README.md'], 'docs/README.md')).toEqual(['README.md']);
		expect(docsOf(['readme.markdown', 'guide.md'])).toEqual(['guide.md']);
		expect(docsOf(['README.md', 'guide.md'], null)).toEqual(['README.md', 'guide.md']);
	});

	test('are grouped by folder in their order', () => {
		expect(docFolders(docsOf(paths, 'README.md')).map(({ folder, paths: inIt }) => [folder, inIt.length])).toEqual([
			['docs/', 3],
			['docs/config/', 1],
			['', 1],
			['api/', 1],
			['common/', 1],
		]);
	});
});

const answering = answers => {
	const asked = [];

	globalThis.fetch = async request => {
		const address = String(request?.url ?? request);

		asked.push(address);

		const answer = answers.shift();

		if (answer instanceof Error) throw answer;

		return answer ?? new Response('', { status: 404 });
	};

	return asked;
};

const lithium = { host: 'github', repo: 'CaffeineMC/lithium' };

describe("listing a repository's documents", () => {
	test("asks GitHub's tree once for the session, and says when GitHub cut the tree short", async () => {
		const asked = answering([
			Response.json({
				truncated: true,
				tree: [
					{ path: 'docs', type: 'tree' },
					{ path: 'docs/usage.md', type: 'blob' },
					{ path: 'README.md', type: 'blob' },
				],
			}),
		]);

		expect(await listDocs(lithium, 'README.md')).toEqual({ docs: ['docs/usage.md'], truncated: true });
		expect(await listDocs(lithium, 'README.md')).toEqual({ docs: ['docs/usage.md'], truncated: true });
		expect(asked).toEqual(['https://api.github.com/repos/CaffeineMC/lithium/git/trees/HEAD?recursive=1']);
	});

	test('says plainly that GitHub turned it away for asking too often, and from when it takes more', async () => {
		answering([
			new Response('{"message":"API rate limit exceeded"}', {
				status: 403,
				headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' },
			}),
		]);

		const error = await listDocs(lithium, 'README.md').catch(failed => failed);

		expect(error.limited).toBe(true);
		expect(error.message).toStartWith(
			"GitHub turned away the listing of the repository's files: it lets one address ask only so often, 60 times an hour, and this one has asked enough for now. It takes more from ",
		);
		expect(sessionStorage.length).toBe(0);
	});

	test('says which host failed and how, a refusal from Codeberg, an error status or no answer at all', async () => {
		answering([new Response('', { status: 429 })]);
		expect((await listDocs({ host: 'codeberg', repo: 'a/b' }).catch(failed => failed)).message).toBe(
			"Codeberg turned away the listing of the repository's files: it lets one address ask only so often, and this one has asked enough for now.",
		);

		answering([new Response('', { status: 500 })]);
		expect((await listDocs(lithium).catch(failed => failed)).message).toBe(
			"GitHub did not list the repository's files: it answered 500.",
		);

		answering([new TypeError('Failed to fetch')]);

		const unreached = await listDocs(lithium).catch(failed => failed);

		expect(unreached.message).toBe("GitHub could not be reached to list the repository's files: Failed to fetch");
		expect(unreached.limited).toBe(false);
	});

	test('reads every page of a GitLab tree, and stops at the most it asks for as cut short', async () => {
		const page = (path, next) =>
			Response.json([{ path, type: 'blob' }], { headers: next ? { 'x-next-page': String(next) } : {} });
		const asked = answering([page('docs/a.md', 2), page('b.md')]);

		expect(await listDocs({ host: 'gitlab', repo: 'g/r' })).toEqual({ docs: ['docs/a.md', 'b.md'], truncated: false });
		expect(asked).toEqual([
			'https://gitlab.com/api/v4/projects/g%2Fr/repository/tree?recursive=true&per_page=100&page=1',
			'https://gitlab.com/api/v4/projects/g%2Fr/repository/tree?recursive=true&per_page=100&page=2',
		]);

		answering(Array.from({ length: MOST_PAGES + 1 }, (_, at) => page(`p${at}.md`, at + 2)));
		expect((await listDocs({ host: 'gitlab', repo: 'g/huge' })).truncated).toBe(true);
	});

	test("follows Codeberg's pages while it says the tree goes on", async () => {
		const asked = answering([
			Response.json({ truncated: true, tree: [{ path: 'a.md', type: 'blob' }] }),
			Response.json({ truncated: false, tree: [{ path: 'docs/b.md', type: 'blob' }] }),
		]);

		expect(await listDocs({ host: 'codeberg', repo: 'c/r' })).toEqual({
			docs: ['docs/b.md', 'a.md'],
			truncated: false,
		});
		expect(asked.at(-1)).toBe('https://codeberg.org/api/v1/repos/c/r/git/trees/HEAD?recursive=true&page=2');
	});
});

describe('a document shown on its mod page', () => {
	test('finds its images in its own folder, and knows a link to another document or the readme for what it is', async () => {
		const { JSDOM } = await import('jsdom');
		const { renderReadme } = await import('../client/readmeProse');
		const { readmeSources } = await import('../client/search');
		const { docLinks } = await import('../client/repoDocs');
		const { window: parser } = new JSDOM('');
		const html = renderReadme(
			'![The menu](menu.png)\n\n[questions](../faq.md#why) [readme](../../README.md) [code](../../src/Main.java) [elsewhere](https://example.org/faq.md)',
			readmeSources(lithium, 'docs/guide/setup.md'),
			parser,
		);
		const page = new parser.DOMParser().parseFromString(html, 'text/html');
		const leadsTo = docLinks(lithium, ['docs/faq.md', 'docs/guide/setup.md'], 'README.md');

		expect(page.querySelector('img').getAttribute('src')).toBe(
			'https://raw.githubusercontent.com/CaffeineMC/lithium/HEAD/docs/guide/menu.png',
		);
		expect([...page.querySelectorAll('a')].map(link => leadsTo(link.getAttribute('href')))).toEqual([
			'docs/faq.md',
			'readme',
			undefined,
			undefined,
		]);
	});
});

describe('the documents a readme names', () => {
	const paths = ['docs/a-first.md', 'docs/ferries.md', 'docs/sailing.md', 'docs/working-at-sea.md', 'CHANGELOG.md'];
	const listed = (markdown, options) =>
		docContents(
			lithium,
			paths.map(path => ({ path })),
			{ markdown, readme: 'README.md', ...options },
		).map(({ path, title, named }) => [path, title, named]);

	test('come in the order of the list naming the most of them, whatever its heading, before those only mentioned', () => {
		expect(
			listed(
				[
					'Read [the log](CHANGELOG.md) or [ferries](docs/ferries.md) first.',
					'',
					'- [Discord](https://discord.gg/x)',
					'- [One](docs/ferries.md)',
					'',
					'## Anything at all',
					'',
					'- [Working at sea](docs/working-at-sea.md): what works.',
					'- <a href="./docs/sailing.md#speed"><b>Sailing</b></a>',
					'- [here](https://github.com/CaffeineMC/lithium/blob/main/docs/ferries.md)',
				].join('\n'),
			),
		).toEqual([
			['docs/working-at-sea.md', 'Working at sea', true],
			['docs/sailing.md', 'Sailing', true],
			['docs/ferries.md', 'ferries', true],
			['CHANGELOG.md', 'the log', true],
			['docs/a-first.md', 'A first', false],
		]);
	});

	test('fall back to the order of their files, each called by its file, for a readme naming none', () => {
		expect(listed('# Lithium\n\n```\n- [no](docs/ferries.md)\n- [no](docs/sailing.md)\n```')).toEqual(
			paths.map((path, at) => [path, ['A first', 'Ferries', 'Sailing', 'Working at sea', 'Changelog'][at], false]),
		);
	});

	test("are called by their own first heading, unless it is the mod's name or another's too", () => {
		const titled = docContents(
			lithium,
			[
				{ path: 'docs/a.md', title: 'All about A' },
				{ path: 'docs/b-c.md', title: 'Lithium' },
				{ path: 'docs/d.md', title: 'Usage' },
				{ path: 'docs/e.md', title: 'usage' },
			],
			{ markdown: '[Lead](docs/a.md) and [Dee](docs/d.md)', readme: 'README.md', names: ['Lithium'] },
		);

		expect(titled.map(({ title }) => title)).toEqual(['All about A', 'Dee', 'B c', 'E']);
	});

	test("are called by a folder's name for its own page, and an overview for the docs folder's", () => {
		expect(['docs/README.md', 'docs/config/index.md', 'docs/GPS.md', 'api/notes.MD'].map(wordsOf)).toEqual([
			'Overview',
			'Config',
			'GPS',
			'Notes',
		]);
	});
});

describe("a document's address", () => {
	test('is under its mod, and reads back to its file with no listing', () => {
		for (const [path, address] of [
			['docs/ferries.md', 'docs/ferries'],
			['docs/config/index.md', 'docs/config/index'],
			['docs/Commands.markdown', 'docs/Commands.markdown'],
			['docs/a b#1.md', 'docs/a%20b%231'],
			['CHANGELOG.md', 'CHANGELOG'],
		]) {
			expect(docRoute(lithium, path)).toBe(`/mod/github/CaffeineMC/lithium/${address}`);
			expect(docAt(address)).toBe(path);
		}
	});

	test("names no file outside the repository, whose words would show as the mod's", () => {
		for (const address of ['..%2F..%2Fsomeone%2Felse', '../x', 'docs/%2e%2e/%2e%2e/x', 'docs//x', 'docs/..%5Cx', '%'])
			expect(docAt(address)).toBeUndefined();
	});
});

describe('a link to a repository', () => {
	test('is known on every host, with the document it names as it is now', () => {
		expect(linkedRepository('https://github.com/a/b')).toEqual({ host: 'github', repo: 'a/b', hash: '' });
		expect(linkedRepository('https://github.com/a/b.git#use')).toEqual({ host: 'github', repo: 'a/b', hash: '#use' });
		expect(linkedRepository('https://github.com/a/b/blob/main/README.md')).toEqual({
			host: 'github',
			repo: 'a/b',
			hash: '',
		});
		expect(linkedRepository('https://github.com/a/b/blob/main/docs/x%20y.md#z')).toEqual({
			host: 'github',
			repo: 'a/b',
			path: 'docs/x y.md',
			hash: '#z',
		});
		expect(linkedRepository('https://codeberg.org/a/b/src/branch/main/docs/x.md').path).toBe('docs/x.md');
		expect(linkedRepository('https://gitlab.com/g/s/b/-/blob/main/docs/x.md')).toMatchObject({
			host: 'gitlab',
			repo: 'g/s/b',
			path: 'docs/x.md',
		});
	});

	test('is left alone where a page here would not say the same: releases, issues, code, a file at a tag', () => {
		for (const href of [
			'https://github.com/a/b/releases',
			'https://github.com/a/b/issues?q=x',
			'https://github.com/a/b/blob/main/src/X.java',
			'https://github.com/a/b/blob/v1.0/docs/x.md',
			'https://github.com/a',
			'https://gitlab.com/g/b/-/issues',
			'https://example.org/a/b',
			'mailto:a@b.example',
			'docs/x.md',
		])
			expect(linkedRepository(href)).toBeUndefined();
	});
});

describe('the wait while a host lists the files', () => {
	test('names the host, and says before it starts when that host can take a while', () => {
		expect(listingWait('github')).toBe("Listing the repository's documents on GitHub");
		expect(listingWait('codeberg')).toBe(
			"Listing the repository's documents on Codeberg, which can take half a minute, and longer than it allows for a large repository",
		);
	});
});
