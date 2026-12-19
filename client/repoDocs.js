import { HOSTS } from 'ender-launcher/rank';

import { readmeSources } from './search';

const MARKDOWN = /\.(md|markdown)$/i;

/** Folders whose markdown is not the repository's own documentation: tooling, build output, vendored or generated. */
const NOT_DOCS = new Set([
	'node_modules',
	'build',
	'dist',
	'out',
	'target',
	'bin',
	'run',
	'vendor',
	'vendored',
	'third_party',
	'third-party',
	'thirdparty',
	'generated',
]);

const LICENSE = /^(licen[cs]e|unlicense|copying)([-._].*)?$/i;

/** What is written for working on the code, by people or by their coding agents, rather than for the mod's players. */
const FOR_DEVELOPERS = /^(development|developing|contributing|hacking|claude|agents|gemini)\.(md|markdown)$/i;

const ROOT_README = /^readme\.(md|markdown)$/i;

const DOC_FOLDERS = new Set(['docs', 'doc', 'documentation', 'wiki']);

const directoryOf = path => (path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '');

const nameOf = path => path.slice(path.lastIndexOf('/') + 1);

const isDocs = path => DOC_FOLDERS.has(path.split('/')[0].toLowerCase()) && path.includes('/');

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

/**
 * The markdown documents of a repository's file paths worth reading beside its readme: not the readme the page shows,
 * nothing under a hidden folder such as .github, nor in tooling, build output, vendored or generated folders, and no
 * license. A docs folder comes first, then the rest, folder by folder from the root.
 * @param {string[]} paths - Every file's path in the repository
 * @param {string|null} [readme] - The readme's path the crawl found; none known means the usual one at the root
 * @returns {string[]} The documents' paths, in the order to list them
 */
export const docsOf = (paths, readme) =>
	paths
		.filter(path => MARKDOWN.test(path))
		.filter(path => (typeof readme === 'string' ? path !== readme : !(readme === undefined && ROOT_README.test(path))))
		.filter(path => {
			const folders = path.split('/').slice(0, -1);

			return !folders.some(folder => folder.startsWith('.') || NOT_DOCS.has(folder.toLowerCase()));
		})
		.filter(path => !LICENSE.test(nameOf(path)) && !FOR_DEVELOPERS.test(nameOf(path)))
		.toSorted(
			(a, b) =>
				Number(isDocs(b)) - Number(isDocs(a)) || byName(directoryOf(a), directoryOf(b)) || byName(nameOf(a), nameOf(b)),
		);

/** The documents grouped by folder, in their order: `[{ folder, paths }]`, the root's folder being ''. */
export const docFolders = docs => {
	const folders = new Map();

	for (const path of docs) folders.set(directoryOf(path), [...(folders.get(directoryOf(path)) ?? []), path]);

	return [...folders].map(([folder, paths]) => ({ folder, paths }));
};

/** Pages of a tree asked for at most, on the hosts that page it: past them the listing is said to be cut short. */
export const MOST_PAGES = 10;

/**
 * How each host lists a repository's files from a page on another origin, one page at a time: the address of a page,
 * the paths of the files in its answer, and whether another page follows.
 */
const TREE_HOSTS = {
	github: repo => ({
		url: () => `https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`,
		files: body => body.tree.filter(item => item.type === 'blob').map(item => item.path),
		more: () => false,
		truncated: body => body.truncated === true,
	}),
	codeberg: repo => ({
		url: page => `https://codeberg.org/api/v1/repos/${repo}/git/trees/HEAD?recursive=true&page=${page}`,
		files: body => (body.tree ?? []).filter(item => item.type === 'blob').map(item => item.path),
		more: body => body.truncated === true,
		truncated: () => false,
	}),
	gitlab: repo => ({
		url: page =>
			`https://gitlab.com/api/v4/projects/${encodeURIComponent(repo)}/repository/tree?recursive=true&per_page=100&page=${page}`,
		files: body => body.filter(item => item.type === 'blob').map(item => item.path),
		more: (body, response) => Boolean(response.headers.get('x-next-page')),
		truncated: () => false,
	}),
};

/** A listing the host would not give: `limited` when it turned the visitor away for asking too often. */
export class DocsUnlisted extends Error {
	constructor(message, { limited = false } = {}) {
		super(message);
		this.name = 'DocsUnlisted';
		this.limited = limited;
	}
}

const hostName = entry => HOSTS[entry.host ?? 'github'] ?? 'GitHub';

const resetOf = response => {
	const reset = Number(response.headers.get('x-ratelimit-reset'));

	return reset > 0
		? ` It takes more from ${new Date(reset * 1000).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}.`
		: '';
};

const refused = (entry, response) => {
	const host = hostName(entry);

	if (response.status === 403 || response.status === 429) {
		return new DocsUnlisted(
			`${host} turned away the listing of the repository's files: it lets one address ask only so often${
				(entry.host ?? 'github') === 'github' ? ', 60 times an hour' : ''
			}, and this one has asked enough for now.${resetOf(response)}`,
			{ limited: true },
		);
	}

	return new DocsUnlisted(`${host} did not list the repository's files: it answered ${response.status}.`);
};

const storageKey = entry => `ender-index:docs:${entry.host ?? 'github'}:${entry.repo}`;

const stored = entry => {
	try {
		return JSON.parse(sessionStorage.getItem(storageKey(entry)) ?? 'null') ?? undefined;
	} catch {
		return undefined;
	}
};

/** The documents listed already this session, so a visit back asks the host nothing. */
export const listedDocs = (entry, readme) => {
	const found = stored(entry);

	return found && { docs: docsOf(found.paths, readme), truncated: found.truncated };
};

/**
 * A repository's documents besides its readme, from its host's listing of its files, kept for the session: GitHub
 * answers a visitor who is not signed in 60 times an hour. A listing the host cut short says so, and one it would not
 * give throws a DocsUnlisted saying why.
 * @param {object} entry - The mod, with its host and repository
 * @param {string|null} [readme] - The readme's path the crawl found
 * @param {AbortSignal} [signal] - Stops the listing
 * @returns {Promise<{docs: string[], truncated: boolean}>} The documents in their order, and whether some may be missing
 */
export const listDocs = async (entry, readme, signal) => {
	const known = listedDocs(entry, readme);

	if (known) return known;

	const tree = TREE_HOSTS[entry.host ?? 'github'](entry.repo);
	const paths = [];
	let truncated;

	for (let page = 1; ; ++page) {
		const response = await fetch(tree.url(page), { signal }).catch(error => {
			if (error.name === 'AbortError') throw error;

			throw new DocsUnlisted(
				`${hostName(entry)} could not be reached to list the repository's files: ${error.message}`,
			);
		});

		if (!response.ok) throw refused(entry, response);

		const body = await response.json();

		paths.push(...tree.files(body).filter(path => MARKDOWN.test(path)));
		truncated = tree.truncated(body);

		if (!tree.more(body, response)) break;

		if (page === MOST_PAGES) {
			truncated = true;
			break;
		}
	}

	try {
		sessionStorage.setItem(storageKey(entry), JSON.stringify({ paths, truncated }));
	} catch {
		// A browser that keeps nothing for the session (private windows, a full store) asks again on the next visit
	}

	return { docs: docsOf(paths, readme), truncated };
};

const withoutFragment = href => {
	try {
		const url = new URL(href);

		url.hash = '';

		return url.href;
	} catch {
		return undefined;
	}
};

/**
 * Where a link in a rendered document leads within the repository: the path of one of its documents, `readme` for
 * its readme, or nothing for anywhere else. A link is rendered pointing at its host's page for the file, `..` and all.
 * @param {object} entry - The mod
 * @param {string[]} docs - The documents listed
 * @param {string|null} [readme] - The readme's path the crawl found
 * @returns {Function} From a link's address to what it leads to
 */
export const docLinks = (entry, docs, readme) => {
	const { page } = readmeSources(entry, null);
	const targets = new Map(docs.map(path => [withoutFragment(page(path, { root: true })), path]));

	if (typeof readme === 'string') targets.set(withoutFragment(page(readme, { root: true })), 'readme');

	return href => targets.get(withoutFragment(href));
};

/** Codeberg lists a repository's files slowly, and gives up on a large one; a wait that long is said before it starts. */
const SLOW_HOSTS = new Set(['codeberg']);

/** What the Docs tab says while a host lists the repository's files. */
export const listingWait = host =>
	`Listing the repository's documents on ${hostName({ host })}${SLOW_HOSTS.has(host) ? ', which can take half a minute, and longer than it allows for a large repository' : ''}`;
