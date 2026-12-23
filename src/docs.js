import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { DOC_FOLDERS, docContents, docsOf, titleOfDocument } from '../client/repoDocs';
import { fetchSteady } from './fetch';
import { rawUrl } from './raw';

/** Documents a record names at most, those its readme names first; past them, how many more there are. */
export const DOCS_KEPT = 150;

/** Documents whose words are kept at most, for a mod whose words are, and the longest one kept whole. */
export const WORDS_KEPT = 40;
export const WORDS_MOST = 100_000;

/** Where a mod's documents' words are kept: beside the records, docs/ in place of mods/. */
export const wordsPath = recordPath => recordPath.replace(/^mods\//, 'docs/');

/**
 * Whether a repository's license lets its documents be shown from the index's own pages: any its host could name.
 * One with no license, or terms the host does not know, keeps every right to its words, and they are read from it alone.
 */
export const mayBeCopied = license => Boolean(license) && !/^(noassertion|other|unlicensed)$/i.test(license);

const inDocsFolder = path => path.includes('/') && DOC_FOLDERS.has(path.split('/')[0].toLowerCase());

const READ_AT_ONCE = 4;

/**
 * What a mod's page lists its documents from: each one's path and title, in the order its page shows them, and the
 * words of those in a docs folder where its license lets them be copied. A document that does not load is listed
 * without a title of its own.
 * @param {object} mod - The repository
 * @param {string} mod.host - Its host
 * @param {string} mod.repo - Its name there
 * @param {string} [mod.license] - Its license, as its host names it
 * @param {string|null} [mod.readme] - Its readme's path
 * @param {string} [mod.markdown] - Its readme's text
 * @param {string[]} [mod.names] - What the mod is called
 * @param {string[]} paths - Every file of the repository
 * @param {Function} [read] - Answers a file's text, or undefined when it does not load
 * @returns {Promise<{docs: object[], docsMore: (number|undefined), words: object[]}>} The record's fields, and the words
 */
export const readDocs = async (
	{ host, repo, license, readme, markdown = '', names = [] },
	paths,
	read = async path => {
		const response = await fetchSteady(rawUrl(host, repo, path.split('/').map(encodeURIComponent).join('/')));

		return response.ok ? response.text() : undefined;
	},
) => {
	const entry = { host, repo };
	const inOrder = docs => docContents(entry, docs, { markdown, readme, names });
	const all = inOrder(docsOf(paths, readme).map(path => ({ path })));
	const kept = all.slice(0, DOCS_KEPT).map(({ path }) => path);
	const texts = new Map();
	const waiting = [...kept];

	await Promise.all(
		Array.from({ length: READ_AT_ONCE }, async () => {
			for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
				const text = await read(path);

				if (text !== undefined) texts.set(path, text);
			}
		}),
	);

	const docs = inOrder(kept.map(path => ({ path, title: titleOfDocument(texts.get(path) ?? '') }))).map(
		({ path, title }) => ({ path, title }),
	);

	return {
		docs,
		docsMore: all.length > kept.length ? all.length - kept.length : undefined,
		words: mayBeCopied(license)
			? docs
					.filter(({ path }) => inDocsFolder(path) && texts.has(path) && texts.get(path).length <= WORDS_MOST)
					.slice(0, WORDS_KEPT)
					.map(({ path, title }) => ({ path, title, text: texts.get(path) }))
			: [],
	};
};

/** Keep a mod's documents' words, or leave none of them, as for one that dropped its docs folder or its license. */
export const writeWords = async (data, recordPath, words) => {
	const file = join(data, wordsPath(recordPath));

	if (words.length === 0) return rm(file, { force: true });

	await mkdir(dirname(file), { recursive: true });
	await Bun.write(file, `${JSON.stringify({ docs: words }, undefined, '\t')}\n`);
};

/** Remove the words of every mod whose record is no longer kept: opted out, withheld, deleted or renamed. */
export const pruneWords = async (data, recordPaths) => {
	const kept = new Set(recordPaths);

	await mkdir(join(data, 'docs'), { recursive: true });

	for await (const found of new Bun.Glob('**/*.json').scan(join(data, 'docs')))
		if (!kept.has(`mods/${found}`)) await rm(join(data, 'docs', found), { force: true });
};
