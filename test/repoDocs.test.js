import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

let restore;
let docsOf;
let listingWait;
let docFolders;
let listDocs;
let MOST_PAGES;
let pageFetch;

beforeAll(async () => {
	restore = browser();
	pageFetch = globalThis.fetch;
	({ docsOf, docFolders, listDocs, listingWait, MOST_PAGES } = await import('../client/repoDocs'));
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
			'docs/Commands.markdown',
			'docs/README.md',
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
		expect(docsOf(['README.md', 'guide.md'], null)).toEqual(['guide.md', 'README.md']);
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
		const { renderReadme } = await import('../client/ModPage');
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

describe('the wait while a host lists the files', () => {
	test('names the host, and says before it starts when that host can take a while', () => {
		expect(listingWait('github')).toBe("Listing the repository's documents on GitHub");
		expect(listingWait('codeberg')).toBe(
			"Listing the repository's documents on Codeberg, which can take half a minute, and longer than it allows for a large repository",
		);
	});
});
