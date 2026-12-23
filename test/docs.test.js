import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { titleOfDocument, withoutFrontMatter } from '../client/repoDocs';
import { readWords } from '../scripts/buildSite';
import { docsKept, filesOf } from '../src/crawl';
import { DOCS_KEPT, WORDS_KEPT, WORDS_MOST, mayBeCopied, pruneWords, readDocs, writeWords } from '../src/docs';

let data;

beforeAll(async () => (data = await mkdtemp(join(tmpdir(), 'ender-docs-'))));
afterAll(() => rm(data, { recursive: true, force: true }));

const boats = { host: 'github', repo: 'me/boats', license: 'MIT', readme: 'README.md', names: ['Boats'] };

describe('the title of a document', () => {
	test('is its first top heading as a reader sees it, else the one its metadata gives', () => {
		for (const [markdown, title] of [
			['Words.\n\n## Not this\n\n# The `helm` & *sails*, [here](x.md) ##\n', 'The helm & sails, here'],
			['```sh\n# a comment\n```\n<!-- # hidden -->\n# Real', 'Real'],
			['Sailing\n=======\n\nText', 'Sailing'],
			['<h1 align="center">Big <b>Boats</b> &amp; more</h1>', 'Big Boats & more'],
			['---\ntitle: "From above"\nsee: x\n---\n\nText', 'From above'],
			['---\ntitle: Above\n---\n# Below', 'Below'],
			['# snake_case_name', 'snake_case_name'],
			['# ![logo](a.png)', undefined],
			['Text alone', undefined],
			['', undefined],
		])
			expect(titleOfDocument(markdown)).toBe(title);
	});

	test("leaves a page's own rule alone, taking only metadata off its top", () => {
		expect(withoutFrontMatter('---\na: b\n---\nText')).toBe('Text');
		expect(withoutFrontMatter('---\n\nOnly a rule\n\n---\nText')).toBe('---\n\nOnly a rule\n\n---\nText');
	});
});

describe('what the crawl keeps of a mod', () => {
	const texts = {
		'docs/sailing.md': '# Sailing\n\nHold the helm.',
		'docs/ferries.md': '# Ferries',
		'docs/huge.md': `# Huge\n\n${'x'.repeat(WORDS_MOST)}`,
		'CHANGELOG.md': '# Changes',
	};
	const paths = ['README.md', 'src/Boat.java', 'docs/lost.md', ...Object.keys(texts)];
	const markdown = '- [Sail](docs/sailing.md)\n- [Ferry](docs/ferries.md)';
	const read = async path => texts[path];

	test("is its documents by title in its readme's order, and the words of those in its docs folder", async () => {
		const { docs, docsMore, words } = await readDocs({ ...boats, markdown }, paths, read);

		expect(docs).toEqual([
			{ path: 'docs/sailing.md', title: 'Sailing' },
			{ path: 'docs/ferries.md', title: 'Ferries' },
			{ path: 'docs/huge.md', title: 'Huge' },
			{ path: 'docs/lost.md', title: 'Lost' },
			{ path: 'CHANGELOG.md', title: 'Changes' },
		]);
		expect(docsMore).toBeUndefined();
		expect(words).toEqual([
			{ path: 'docs/sailing.md', title: 'Sailing', text: texts['docs/sailing.md'] },
			{ path: 'docs/ferries.md', title: 'Ferries', text: '# Ferries' },
		]);
	});

	test('is no words where no license lets them be copied', async () => {
		for (const license of [undefined, null, 'NOASSERTION'])
			expect((await readDocs({ ...boats, license }, paths, read)).words).toEqual([]);
		expect(mayBeCopied('MIT')).toBe(true);
	});

	test('stops at so many documents, saying how many more there are', async () => {
		const many = Array.from({ length: DOCS_KEPT + 5 }, (_, at) => `docs/page-${at}.md`);
		const found = await readDocs(boats, many, async path => `# ${path}`);

		expect(found.docs).toHaveLength(DOCS_KEPT);
		expect(found.docsMore).toBe(5);
		expect(found.words).toHaveLength(WORDS_KEPT);
	});

	test('is read again only when something was pushed since, or its license changed', async () => {
		const record = { ...boats, pushed: '2026-12-02T00:00:00Z', releases: [] };
		const recorded = { docs: [{ path: 'docs/old.md', title: 'Old' }], license: 'MIT' };
		let asked = 0;
		const keep = change =>
			docsKept(
				{
					files: paths,
					record,
					recorded,
					checked: '2026-12-10T00:00:00Z',
					readme: 'README.md',
					markdown: async () => markdown,
					...change,
				},
				{ data, read: path => (++asked, read(path)) },
			);

		expect(await keep({ files: undefined })).toEqual({ docs: recorded.docs, docsMore: undefined });
		expect(await keep()).toEqual({ docs: recorded.docs, docsMore: undefined });
		expect(asked).toBe(0);
		expect((await keep({ checked: '2026-12-01T00:00:00Z' })).docs).toHaveLength(5);
		expect((await keep({ recorded: { ...recorded, license: 'GPL-3.0' } })).docs).toHaveLength(5);
		expect((await keep({ recorded: undefined, checked: undefined })).docs).toHaveLength(5);
		expect((await readWords(data)).get('github:me/boats')).toHaveLength(2);
	});

	test('goes with its license, and with its record', async () => {
		const kept = path => Bun.file(join(data, path)).exists();
		const words = [{ path: 'docs/a.md', title: 'A', text: 'A' }];

		await writeWords(data, 'mods/me/boats.json', words);
		await writeWords(data, 'mods/me/left.json', words);
		await writeWords(data, 'mods/me/gone.json', words);
		await writeWords(data, 'mods/me/left.json', []);
		expect(await kept('docs/me/left.json')).toBe(false);

		await pruneWords(data, ['mods/me/boats.json']);
		expect(await kept('docs/me/gone.json')).toBe(false);
		expect(await kept('docs/me/boats.json')).toBe(true);
	});

	test('is looked for weekly, on GitHub alone', async () => {
		const now = '2026-12-10T00:00:00Z';

		expect(await filesOf({ host: 'codeberg', name: 'a/b', now })).toBeUndefined();
		expect(await filesOf({ host: 'github', name: 'a/b', checked: '2026-12-08T00:00:00Z', now })).toBeUndefined();
	});
});
