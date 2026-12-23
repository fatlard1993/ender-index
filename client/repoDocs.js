import { HOSTS } from 'ender-launcher/rank';

import { modPath, readmeLink, readmeSources } from './search';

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

/** Folders that hold a repository's own documentation. */
export const DOC_FOLDERS = new Set(['docs', 'doc', 'documentation', 'wiki']);

const directoryOf = path => (path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '');

const nameOf = path => path.slice(path.lastIndexOf('/') + 1);

const isDocs = path => DOC_FOLDERS.has(path.split('/')[0].toLowerCase()) && path.includes('/');

const INDEX_NAME = /^(readme|index)\.(md|markdown)$/i;

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

/**
 * The markdown documents of a repository's file paths worth reading beside its readme: not the readme the page shows,
 * nothing under a hidden folder such as .github, nor in tooling, build output, vendored or generated folders, and no
 * license. A docs folder comes first, then the rest, folder by folder from the root, a folder's own page before its others.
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
				Number(isDocs(b)) - Number(isDocs(a)) ||
				byName(directoryOf(a), directoryOf(b)) ||
				Number(INDEX_NAME.test(nameOf(b))) - Number(INDEX_NAME.test(nameOf(a))) ||
				byName(nameOf(a), nameOf(b)),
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

/** A heading's anchor as GitHub writes it, in any script, so a link to one works on both. */
export const anchorOf = text =>
	text
		.toLowerCase()
		.trim()
		.replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
		.replace(/\s/g, '-');

const PLAIN_EXTENSION = /\.md$/;

/**
 * Where a document has its own page: its path under its mod's, without the .md. Any other spelling of the extension
 * stays, so a document's path is read back from its address with no listing of the repository to look it up in.
 */
export const docRoute = (entry, path) =>
	`${modPath(entry)}/${path.replace(PLAIN_EXTENSION, '').split('/').map(encodeURIComponent).join('/')}`;

/**
 * The document an address names under its mod's, or undefined for one that is no file's path: a part of it that climbs
 * out of the repository would show another's words as this mod's.
 */
export const docAt = address => {
	const parts = address.split('/').map(part => {
		try {
			return decodeURIComponent(part);
		} catch {
			return '';
		}
	});

	if (parts.some(part => part === '' || part === '.' || part === '..' || /[/\\]/.test(part))) return undefined;

	const path = parts.join('/');

	return MARKDOWN.test(path) ? path : `${path}.md`;
};

/**
 * A file's name as words: working-at-sea.md is Working at sea, docs/config/README.md, its folder's own page, Config,
 * and the docs folder's own, Overview.
 */
export const wordsOf = path => {
	const stem = nameOf(path).replace(MARKDOWN, '');
	const folder = nameOf(directoryOf(path).slice(0, -1));

	if (INDEX_NAME.test(nameOf(path)) && DOC_FOLDERS.has(folder.toLowerCase())) return 'Overview';

	const name = INDEX_NAME.test(nameOf(path)) && folder ? folder : stem;
	const words = name.replaceAll(/[-_\s]+/g, ' ').trim();
	// Shouted, as CHANGELOG is, a name is said as a word; an acronym of a few letters is left as one
	const said = /^[A-Z\s]{5,}$/.test(words) ? words.toLowerCase() : words;

	return said === '' ? path : `${said[0].toUpperCase()}${said.slice(1)}`;
};

const LINK =
	/\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)|<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

const LISTED = /^\s*(?:[-*+]|\d+[.)]|\|)\s*/;

/** A link's words when they name what it leads to: not a picture, a path, or a word that only points. */
const nameFrom = words => {
	const plain = words
		.replaceAll(/!\[[^\]]*\](\([^)]*\))?|<[^>]*>/g, '')
		.replaceAll(/[`*_]+/g, '')
		.trim();

	return plain === '' ||
		plain.length > 60 ||
		/\.(md|markdown)$|\//i.test(plain) ||
		/^(here|this|link|see|more|read more|docs?|documentation|details)$/i.test(plain)
		? undefined
		: plain;
};

/** The documents these lines link to, in their order, each once, with what the link calls it. */
const linkedIn = (lines, leadsTo) => {
	const found = new Map();

	for (const [, words, href, htmlHref, htmlWords] of lines.join('\n').matchAll(LINK)) {
		const path = leadsTo(href ?? htmlHref);

		if (path && !found.get(path)) found.set(path, nameFrom(words ?? htmlWords));
	}

	return found;
};

/** A readme's lists and tables, each the lines of one, blank lines inside it and what wraps under an item included. */
const listsIn = lines => {
	const lists = [];
	let list;

	for (const line of lines) {
		if (LISTED.test(line)) {
			if (!list) lists.push((list = []));
			list.push(line);
		} else if (/^\S/.test(line)) list = undefined;
		else list?.push(line);
	}

	return lists;
};

/**
 * The documents a readme names, in its order, each with what the readme calls it: first those of the list naming the
 * most of them, which is its table of contents whatever heading it is under, then those it only mentions.
 */
export const namedByReadme = (markdown, leadsTo) => {
	const lines = markdown.replaceAll(/^(```|~~~)[\s\S]*?^\1/gm, '').split('\n');
	const contents = listsIn(lines)
		.map(list => linkedIn(list, leadsTo))
		.reduce((most, found) => (found.size > most.size ? found : most), new Map());
	const mentioned = linkedIn(lines, leadsTo);

	if (contents.size < 2) return mentioned;

	return new Map([
		...[...contents].map(([path, name]) => [path, name ?? mentioned.get(path)]),
		...[...mentioned].filter(([path]) => !contents.has(path)),
	]);
};

/**
 * A mod's documents as its page lists them: those its readme names in the readme's order, then the rest as docsOf
 * orders them. Each is called by its own first heading, unless that is the mod's name or another document's too, and
 * failing that by what the readme calls it, then by its file's name in words.
 * @param {object} entry - The mod
 * @param {Array<{path: string, title: (string|undefined)}>} docs - Its documents, with the first heading of those the crawl read
 * @param {object} options - What else is known of them
 * @param {string} [options.markdown] - The readme's text
 * @param {string|null} [options.readme] - The readme's path
 * @param {Map<string, string>} [options.headings] - The first heading of each read since, for one nothing else names
 * @param {string[]} [options.names] - What the mod is called
 * @returns {Array<{path: string, title: string, named: boolean}>} The documents in their order
 */
export const docContents = (entry, docs, { markdown = '', readme, headings = new Map(), names = [] } = {}) => {
	const { page } = readmeSources(entry, readme);
	const paths = docs.map(({ path }) => path);
	const leadsTo = docLinks(entry, paths, null);
	const named = namedByReadme(markdown, href => {
		const url = readmeLink(href, page);
		const linked = linkedRepository(url);

		return leadsTo(url) ?? (linked?.repo === entry.repo ? paths.find(path => path === linked.path) : undefined);
	});
	const same = title => title.toLowerCase().trim();
	const own = new Set(names.map(same));
	const uses = Map.groupBy(
		docs.filter(({ title }) => title),
		({ title }) => same(title),
	);
	const usable = title => title && !own.has(same(title)) && uses.get(same(title)).length === 1;
	const at = path => [...named.keys()].indexOf(path);

	return docs
		.map(({ path, title }) => ({
			path,
			title: usable(title) ? title : (named.get(path) ?? headings.get(path) ?? wordsOf(path)),
			named: named.has(path),
		}))
		.toSorted((a, b) => Number(b.named) - Number(a.named) || (a.named ? at(a.path) - at(b.path) : 0));
};

/** Refs that name a repository as it is now, as its page here shows it; any other pins a file as it was. */
const NOW = '(?:HEAD|main|master)';

/** How an address on each host names a repository, and a file of it as it is now. */
const LINKED_REPOSITORIES = [
	['github', 'github.com', new RegExp(`^/([^/]+/[^/]+?)(?:\\.git)?(?:/(?:blob|tree)/${NOW}(?:/(.*))?)?/?$`)],
	['codeberg', 'codeberg.org', new RegExp(`^/([^/]+/[^/]+?)(?:\\.git)?(?:/src/branch/${NOW}(?:/(.*))?)?/?$`)],
	[
		'gitlab',
		'gitlab.com',
		new RegExp(`^/([^/]+(?:/[^/]+)*?/[^/]+?)(?:\\.git)?(?:/-/(?:blob|tree)/${NOW}(?:/(.*))?)?/?$`),
	],
];

/**
 * The repository a link leads to, on any host the index reads, and the document of it when it names one; undefined
 * for anywhere a mod's page here does not stand in for: its releases, its issues, a file of its code.
 */
export const linkedRepository = href => {
	if (!URL.canParse(href)) return undefined;

	const { protocol, hostname, pathname, hash, search } = new URL(href);

	if (!/^https?:$/.test(protocol) || search) return undefined;

	for (const [host, name, pattern] of LINKED_REPOSITORIES) {
		if (hostname.replace(/^www\./, '') !== name) continue;

		const [, repo, file] = pathname.match(pattern) ?? [];

		if (!repo || repo.includes('/-')) return undefined;
		if (!file) return { host, repo, hash };

		const path = MARKDOWN.test(file) ? docAt(file) : undefined;

		if (path === undefined) return undefined;

		return ROOT_README.test(path) ? { host, repo, hash } : { host, repo, path, hash };
	}

	return undefined;
};

const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** A document without the metadata a site generator reads off its top, which is no part of what it says. */
export const withoutFrontMatter = markdown => {
	const [whole, fields] = markdown.match(FRONT_MATTER) ?? [];

	return fields !== undefined && /^[\w-]+[ \t]*:/m.test(fields) ? markdown.slice(whole.length) : markdown;
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

/** A heading's markdown as the words a reader sees. */
const headingWords = markup =>
	markup
		.replaceAll(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])?/g, '')
		.replaceAll(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
		.replaceAll(/<[^>]+>/g, '')
		.replaceAll(/`([^`]*)`/g, '$1')
		.replaceAll(/(\*\*|__|\*|~~)(?=\S)(.*?)\1/g, '$2')
		.replaceAll(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name])
		.replaceAll(/\\([!-/:-@[-`{-~])/g, '$1')
		.replaceAll(/\s+/g, ' ')
		.trim();

const TITLE_MOST = 120;

/** A document's own title: its first top heading, or the one its metadata gives; undefined when it has neither. */
export const titleOfDocument = markdown => {
	const [, fields = ''] = markdown.match(FRONT_MATTER) ?? [];
	const body = withoutFrontMatter(markdown)
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/^ {0,3}(```|~~~)[\s\S]*?^ {0,3}\1.*$/gm, '');
	const found = body.match(
		/^ {0,3}#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$|^ {0,3}(\S.*)\r?\n {0,3}=+[ \t]*$|<h1\b[^>]*>([\s\S]*?)<\/h1>/im,
	);
	const heading = headingWords(found?.[1] ?? found?.[2] ?? found?.[3] ?? '');
	const title = heading || headingWords(fields.match(/^title[ \t]*:[ \t]*["']?(.*?)["']?[ \t]*$/m)?.[1] ?? '');

	return title && title.length <= TITLE_MOST ? title : undefined;
};
