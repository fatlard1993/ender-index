import { HOSTS, fit, ownerOf } from 'ender-launcher/rank';
import { specFor } from 'ender-launcher/spec';
import { supportOf } from 'ender-launcher/support';

import { ROUTES, hrefOf, routeTo } from './route';

/** The index's data: the data branch, whose history is replaced nightly so the repository does not grow with it. */
export const INDEX = 'https://raw.githubusercontent.com/fatlard1993/ender-index/data';

export const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

export const REPOSITORY = 'https://github.com/fatlard1993/ender-index';

/** Where the index itself, and ender, are supported. */

export const LOADERS = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };

export const SIDES = { client: 'Client only', server: 'Server only', both: 'Client and server' };

export const RELEASED = { 90: 'Released in 3 months', 365: 'Released in a year', 730: 'Released in 2 years' };

export const SORTS = {
	best: 'Best match',
	stars: 'Most stars',
	downloads: 'Most downloads',
	used: 'Most used',
	released: 'Newest release',
	pushed: 'Recently pushed',
	name: 'Name',
};

const REACHABLE = ['network', 'exec', 'native', 'classloading', 'unsafe', 'warnings'];

const oneOf = (value, choices) => (value in choices ? value : undefined);

/** What a page address asks for, so a search can be linked to. */
/** An author as the address names one: a GitHub owner bare, any other host's as `host:owner`. */
const authorOf = value => {
	if (!value) return undefined;

	const [host, owner] = value.includes(':') ? value.split(':') : ['github', value];

	return HOSTS[host] && owner ? `${host}:${owner.toLowerCase()}` : undefined;
};

/** Where the page lists every mod the index gave a theme. */
export const tagPath = tag => `${hrefOf(ROUTES.mods)}${writeQuery({ tag })}`;

/** Where the page lists every mod an entry's owner has in the index. */
export const authorPath = entry => `${hrefOf(ROUTES.mods)}${writeQuery({ author: ownerOf(entry) })}`;

export const readQuery = search => {
	const params = new URLSearchParams(search);

	return {
		query: params.get('q') ?? '',
		minecraft: params.get('mc') || undefined,
		loader: oneOf(params.get('loader'), LOADERS),
		side: oneOf(params.get('side'), SIDES),
		released: oneOf(params.get('released'), RELEASED),
		host: oneOf(params.get('host'), HOSTS),
		sort: oneOf(params.get('sort'), SORTS) ?? 'best',
		avoid: (params.get('avoid') ?? '').split(',').filter(capability => REACHABLE.includes(capability)),
		support: params.get('support') === '1',
		author: authorOf(params.get('author')),
		tag: params.get('tag')?.trim().toLowerCase() || undefined,
		starred: params.get('starred') === '1',
		elsewhere: params.get('elsewhere') !== '0',
	};
};

export const writeQuery = ({
	query,
	minecraft,
	loader,
	side,
	released,
	host,
	sort,
	avoid = [],
	support,
	author,
	tag,
	starred,
	elsewhere = true,
}) => {
	const params = new URLSearchParams();

	if (query?.trim()) params.set('q', query.trim());
	if (minecraft) params.set('mc', minecraft);
	if (loader) params.set('loader', loader);
	if (side) params.set('side', side);
	if (released) params.set('released', released);
	if (host) params.set('host', host);
	if (sort && sort !== 'best') params.set('sort', sort);
	if (avoid.length > 0) params.set('avoid', avoid.join(','));
	if (support) params.set('support', '1');
	if (author) params.set('author', author.replace(/^github:/, ''));
	if (tag) params.set('tag', tag);
	if (starred) params.set('starred', '1');
	if (!elsewhere) params.set('elsewhere', '0');

	const written = params.toString();

	return written ? `?${written}` : '';
};

/**
 * Whether a search weaves in what other sites find: only for words typed and the best match first, and only while every
 * filter on is one they answer too. What a jar's code can reach, its side, its theme, its author and whether it takes
 * support are the index's to say of the jars it scanned, and other sites' mods are not among them.
 */
export const asksElsewhere = ({
	query,
	sort = 'best',
	side,
	released,
	host,
	avoid = [],
	support,
	author,
	tag,
	starred,
	elsewhere = true,
}) =>
	elsewhere &&
	Boolean(query?.trim()) &&
	sort === 'best' &&
	!side &&
	!released &&
	!host &&
	avoid.length === 0 &&
	!support &&
	!author &&
	!tag &&
	!starred;

const DAY = 24 * 60 * 60 * 1000;

const time = date => (date ? Date.parse(date) : 0);

const ORDER = {
	stars: entry => entry.stars ?? 0,
	downloads: entry => entry.downloads ?? 0,
	used: entry => entry.usedBy ?? 0,
	released: entry => time(entry.latest?.published),
	pushed: entry => time(entry.pushed),
};

/**
 * Ranked results narrowed by the filters the ranking does not know, and put in the order asked for.
 * Ties keep the ranking's order, so the best match among equals comes first.
 */
export const refine = (
	ranked,
	{ side, released, host, sort = 'best', avoid = [], support, author, tag, starredKeys },
	now = Date.now(),
) => {
	const kept = ranked.filter(
		({ entry }) =>
			(!side || (entry.environment ?? 'both') === side) &&
			(!released || time(entry.latest?.published) >= now - Number(released) * DAY) &&
			(!host || (entry.host ?? 'github') === host) &&
			(!support || (entry.funding?.length ?? 0) > 0) &&
			(!author || ownerOf(entry) === author) &&
			(!tag || (entry.tags ?? []).includes(tag)) &&
			(!starredKeys || starredKeys.has(starKey(entry))) &&
			!(entry.latest?.capabilities ?? []).some(capability => avoid.includes(capability)) &&
			!(avoid.includes('warnings') && (entry.latest?.warnings?.length > 0 || entry.latest?.secrets?.length > 0)),
	);

	if (sort === 'name') return kept.toSorted((a, b) => titleOf(a.entry).localeCompare(titleOf(b.entry)));
	if (!(sort in ORDER)) return kept;

	return kept.toSorted((a, b) => ORDER[sort](b.entry) - ORDER[sort](a.entry));
};

const SITES = {
	github: 'https://github.com',
	codeberg: 'https://codeberg.org',
	gitlab: 'https://gitlab.com',
	gist: 'https://gist.github.com',
};

export const repositoryUrl = entry =>
	entry.host === 'modrinth'
		? `https://modrinth.com/modpack/${entry.repo.split('/').at(-1)}`
		: `${SITES[entry.host ?? 'github']}/${entry.repo}`;

/** Where a repository named as repos.txt names one, `owner/repo` on GitHub or `host:owner/repo`, can be read. */
export const lineUrl = line => {
	const [host, repo] = line.includes(':') ? line.split(':') : ['github', line];

	return repositoryUrl({ host, repo });
};

/** GitLab puts its releases behind the `/-/` it keeps its own pages under. */
export const releasesUrl = entry => `${repositoryUrl(entry)}/${entry.host === 'gitlab' ? '-/' : ''}releases`;

export const releaseUrl = entry =>
	`${releasesUrl(entry)}/${entry.host === 'gitlab' ? '' : 'tag/'}${encodeURIComponent(entry.latest.tag)}`;

/** What a player takes on in installing a mod its author published no jar of. */
export const BUILT_FROM_SOURCE =
	'Its author has published no jar, so ender builds one from its source: that runs its gradle scripts on your machine with your permissions, and a first build takes minutes.';

/** --build is how a player allows ender to build a mod with no jar from its source. */
export const installCommand = entry =>
	`ender add ${specFor(entry.host ?? 'github', entry.repo)}${entry.fromSource ? ' --build' : ''}`;

/** Release ids from Mojang's manifest, newest first; snapshots are left out, as mods rarely target them. */
export const releasedVersions = manifest =>
	(manifest?.versions ?? []).filter(version => version.type === 'release').map(version => version.id);

/**
 * The game versions to name on an entry: the one searched for first, then the newest its jars declare,
 * and how many more they fit.
 */
const version = text => text.trim().replace(/-$/, '');

/** Whether `upper` is the version just past every release of `lower`'s line: 26.2 after 26.1, 1.22 after 1.21.4. */
const nextLine = (lower, upper) => {
	const [a, b] = [lower.split('.'), upper.split('.')];

	return (
		b.length >= 2 &&
		a.slice(0, b.length - 1).join('.') === b.slice(0, -1).join('.') &&
		Number(b.at(-1)) === Number(a[b.length - 1]) + 1
	);
};

/** A version and every patch of it: 26.1.x for 26.1, while 1.21.1 has no patches of its own to stand for. */
const withPatches = lower => (lower.split('.').length >= 3 ? lower : `${lower}.x`);

const BOUND = /^(>=|>|<=|<)\s*([\w.+-]+)$/;

/**
 * A game version range as a player reads it, in the common shapes jars write them: Fabric's `>=1.21 <=1.21.4` and
 * `~1.21.1`, alternatives joined by `||`, and Forge's `[1.21.1,1.21.2)` and `[1.21.1]`. One in any other shape is shown as written.
 */
export const rangeLabel = range => {
	const text = (range ?? '').trim();

	if (text === '' || text === '*') return 'any version';
	if (text.includes('||')) return text.split('||').map(rangeLabel).join(', ');

	const exact = text.match(/^\[\s*([^,\][()]+?)\s*\]$/);

	if (exact) return version(exact[1]);

	const maven = text.match(/^\[\s*([^,\]]+)\s*,\s*([^\])]*)\s*([\])])$/);

	if (maven) {
		const [, lower, upper, close] = maven;

		if (upper === '') return `${version(lower)} and later`;
		if (close === ']') return `${version(lower)} to ${version(upper)}`;

		return nextLine(version(lower), version(upper))
			? withPatches(version(lower))
			: `${version(lower)} up to ${version(upper)}`;
	}

	if (/^[=~^]?\s*[\d][\w.+-]*$/.test(text)) {
		const plain = version(text.replace(/^[=~^]\s*/, ''));

		return text.startsWith('^') || text.startsWith('~') ? `${plain}+` : plain;
	}

	const bounds = text.split(/\s+/).map(part => part.match(BOUND));

	if (bounds.some(bound => bound === null)) return text;

	const lower = bounds.find(([, operator]) => operator.startsWith('>'));
	const upper = bounds.find(([, operator]) => operator.startsWith('<'));

	if (lower && !upper) return `${version(lower[2])} and later`;
	if (upper && !lower) return `up to ${version(upper[2])}`;
	if (upper[1] === '<=') return `${version(lower[2])} to ${version(upper[2])}`;

	return nextLine(version(lower[2]), version(upper[2]))
		? withPatches(version(lower[2]))
		: `${version(lower[2])} up to ${version(upper[2])}`;
};

export const fittingVersions = (entry, versions, { minecraft, shown = 3 } = {}) => {
	const fitting = versions.filter(version => fit(entry.targets, { minecraft: version }) === 2);
	const named =
		minecraft && fitting.includes(minecraft) ? [minecraft, ...fitting.filter(v => v !== minecraft)] : fitting;

	return { versions: named.slice(0, shown), more: Math.max(0, named.length - shown) };
};

const SUMMARY_SOURCES = { jar: 'from its jar', readme: 'from its readme' };

/** What a repository says it is, or the crawl's summary of it with where that came from. */
export const aboutOf = entry => {
	if (entry.description) return { text: entry.description };
	if (entry.summary) return { text: entry.summary.text, from: SUMMARY_SOURCES[entry.summary.from] };

	return undefined;
};

export { supportOf };

/** A name as written for one game version or loader, as `X for 1.20.1` or `X (NeoForge Version)`, without that. */
const withoutVersion = name =>
	name
		.replace(/\s+for\s+(?:minecraft\s+)?\d+(?:\.\d+)+\S*$/i, '')
		.replace(/\s*\((?:[^()]*\b(?:version|fabric|forge|neoforge|quilt)\b[^()]*|\d+(?:\.\d+)+)\)$/i, '')
		.trim();

/** A name as compared with another: its letters and digits alone, any case. */
const plain = name => name.toLowerCase().replace(/[^a-z\d]/g, '');

/** The words every name starts with, without what they leave hanging, as `EMF Compat` of `EMF Compat: Core` and the rest. */
const sharedStart = names => {
	const [first, ...rest] = names.map(name => name.split(/\s+/));
	let words = first.length;

	for (const other of rest)
		words = Math.min(
			words,
			first.findIndex((word, at) => word !== other[at]) === -1
				? words
				: first.findIndex((word, at) => word !== other[at]),
		);

	return first
		.slice(0, words)
		.join(' ')
		.replace(/[\s:,(-]+$/, '');
};

/**
 * What to call a mod whose jars hold several: the one its repository is named for, else the words all of them start
 * with, else the first. Before choosing, a name its template left unfilled is dropped, one written for a game version
 * or loader is read without it, and spellings differing only in spaces or case are one, written as the one with
 * capitals: `Carpet TCTC Addition` of one for each game version.
 */
export const mainName = (names, repo = '') => {
	const kept = new Map();

	for (const name of names.filter(name => name && !/\$\{/.test(name)).map(withoutVersion)) {
		const known = kept.get(plain(name));

		if (!known || (known === known.toLowerCase() && name !== name.toLowerCase())) kept.set(plain(name), name);
	}

	const choices = [...kept.values()];

	if (choices.length <= 1) return choices[0];

	const repoName = plain(repo.split('/').at(-1));
	const named = choices.find(name => plain(name) === repoName);

	if (named) return named;

	const near = choices.filter(name => plain(name).startsWith(repoName) || repoName.startsWith(plain(name)));
	const shared = sharedStart(near.length > 1 ? near : choices);

	return shared.length >= 4 ? shared : (near[0] ?? choices[0]);
};

/** A mod's name: what its jars call it, one name where they hold several mods; its repository where they name none. */
export const titleOf = entry =>
	mainName(
		(entry.latest?.mods ?? []).map(mod => mod.name ?? mod.id),
		entry.repo,
	) ?? entry.repo;

export const loadersOf = entry =>
	[...new Set((entry.latest?.mods ?? []).map(mod => mod.loader))].map(loader => LOADERS[loader] ?? loader);

/** What a capability means, said as what the code can do: a finding, not a verdict. */
export const CAPABILITIES = {
	exec: 'Its code can start other programs',
	classloading: 'Its code can define classes while running, which a scan of the jar cannot read',
	native: 'Its code can load native libraries',
	network: 'Its code can open network connections',
	unsafe: "Its code uses Unsafe, which reaches memory past Java's checks",
};

/** What a scan warns of: things code does that have an innocent reason as often as not. */
export const WARNINGS = {
	webhook: 'Its code names a chat webhook, a way to post messages into Discord or Telegram',
	session: "Its code reads Minecraft's session token, or a launcher's saved accounts",
	persistence: 'Its code names a place that starts programs when the computer starts',
	clipboard: 'Its code reads or writes the system clipboard',
	hidden: 'It holds a jar or a class under the name of some other kind of file',
	initializer: 'Code its entry point runs as it loads, in a static initializer, reaches what a payload would',
	zip: 'Its archive would be read differently by different tools, which can hide a class from a scan',
	unsourced:
		"It has classes reaching the network or other programs that its repository's source at that release does not",
};

/** How much a finding should make a player stop and look, from least to most; secrets are an alarm apart from these. */
export const LEVELS = { common: 'Common', notable: 'Worth a look', unusual: 'Unusual' };

/**
 * Each finding as a player would want it said: how much it should make them look, a few words for it, and what it
 * usually means. The finding's own name and the calls behind it stay one press away, on the mod's page.
 */
export const FINDING_GUIDE = {
	network: {
		level: 'common',
		label: 'talks to the internet',
		meaning: 'usually update checks, skins, voice chat or telemetry',
	},
	unsafe: {
		level: 'common',
		label: "goes past Java's memory checks",
		meaning: 'usually for speed, often in a library it bundles',
	},
	hosts: { level: 'common', label: 'names web addresses', meaning: 'links it shows, or services it calls' },
	classloading: {
		level: 'notable',
		label: 'loads code while it runs',
		meaning: 'usually a framework or scripting; code loaded later is code no scan has read',
	},
	native: {
		level: 'notable',
		label: 'runs native code',
		meaning: 'usually audio, voice or speed libraries; nothing here can read what native code does',
	},
	webhook: {
		level: 'notable',
		label: 'posts into a chat',
		meaning: 'normal for a server relaying chat to Discord, odd in a mod that runs on your game',
	},
	session: {
		level: 'notable',
		label: 'reads your login token',
		meaning: 'expected in account and login mods, and nowhere else',
	},
	clipboard: { level: 'notable', label: 'uses your clipboard', meaning: 'usually a copy button' },
	unsourced: {
		level: 'notable',
		label: 'has code its source does not',
		meaning: 'often a release built from another branch; a class slipped into a build looks the same',
	},
	unreadable: {
		level: 'notable',
		label: 'has code the scan could not read',
		meaning: 'usually a build tool quirk; what cannot be read cannot be reported',
	},
	exec: {
		level: 'unusual',
		label: 'starts other programs',
		meaning: 'usually to open a folder or a link; few mods need it',
	},
	persistence: {
		level: 'unusual',
		label: 'starts with your computer',
		meaning: 'almost no mod has a reason to keep running after the game closes',
	},
	hidden: {
		level: 'unusual',
		label: 'hides code',
		meaning: 'a jar or class kept under the name of some other kind of file',
	},
	initializer: {
		level: 'unusual',
		label: 'reaches out as it loads',
		meaning: 'where fractureiser hid its first step; mods rarely do anything there',
	},
	zip: {
		level: 'unusual',
		label: 'is built to read two ways',
		meaning: 'different tools would see different files in it',
	},
};

/**
 * A finding's guide, or for one the guide does not know yet, as a scanner newer than this page can name, the finding's
 * own name at Worth a look: shown plainly rather than left out, since leaving out a finding hides it.
 */
export const guideOf = name => FINDING_GUIDE[name] ?? { level: 'notable', label: name, meaning: '' };

/** The findings of a list, most serious first, every one of them. */
export const byLevel = names => names.toSorted((a, b) => levelRank(guideOf(b).level) - levelRank(guideOf(a).level));

const levelRank = level => Object.keys(LEVELS).indexOf(level);

/** What the filters can hide a mod for: each thing its code reaches, and any warning at all. */
export const AVOIDABLE = {
	...CAPABILITIES,
	warnings: 'It warns of something, or names where other programs keep logins',
};

/** Each thing the filters hide a mod for, in the words its chip uses on a card. */
export const avoidLabel = name => (name === 'warnings' ? 'has any warning' : guideOf(name).label);

/** Where other programs keep their logins, by the name a scan gives each. */
export const SECRET_STORES = {
	discord: "Discord's login token",
	browser: "a browser's saved logins and cookies",
	wallet: 'a cryptocurrency wallet',
	telegram: "Telegram's session",
	steam: "Steam's sign in",
	launcher: "another Minecraft launcher's accounts",
};

/** What it means that a jar's code names other programs' secret stores, which no mod has a reason to. */
export const secretsSentence = stores =>
	`Its code names where ${stores.map(store => SECRET_STORES[store] ?? store).join(', ')} ${stores.length === 1 ? 'is' : 'are'} kept. No mod has a reason to, and stealing those is what Minecraft malware is for; ender will not install it unless you trust it.`;

/** A finding by the name the search listing gives it, as a person would read it. */
export const findingLabel = name =>
	name.startsWith('secrets:') ? `names ${SECRET_STORES[name.slice(8)] ?? name.slice(8)}` : guideOf(name).label;

/** A repository's page here. A GitLab owner can be a nested group, so it is one encoded segment. */
export const modPath = entry => {
	const split = entry.repo.lastIndexOf('/');

	return routeTo('mod', {
		host: entry.host ?? 'github',
		owner: encodeURIComponent(entry.repo.slice(0, split)),
		name: encodeURIComponent(entry.repo.slice(split + 1)),
	});
};

const RECORD_DIRECTORIES = { github: '', codeberg: 'codeberg.org/', gitlab: 'gitlab.com/' };

export const recordUrl = (entry, base = INDEX) =>
	`${base}/mods/${RECORD_DIRECTORIES[entry.host ?? 'github']}${entry.repo}.json`;

/** GitHub serves any account's picture by name; the other hosts need a request to find theirs. */
export const avatarUrl = (entry, size = 96) =>
	(entry.host ?? 'github') === 'github' ? `https://github.com/${entry.repo.split('/')[0]}.png?size=${size}` : undefined;

/** The icon its jar declares, kept by the crawl, and failing that its owner's picture. */
export const pictureUrl = (entry, size = 96, base = INDEX) =>
	entry.icon ? `${base}/icons/${entry.icon}` : avatarUrl(entry, size);

const README_NAMES = ['README.md', 'readme.md', 'Readme.md', 'README.MD', 'README'];

/** A file's path as an address holds it; a link's own path is one already. */
const inAddress = path => path.split('/').map(encodeURIComponent).join('/');

/** How each host's readme and the files beside it are reached from a page on another origin. */
const README_HOSTS = {
	github: repo => ({
		fetch: path => `https://raw.githubusercontent.com/${repo}/HEAD/${inAddress(path)}`,
		raw: path => `https://raw.githubusercontent.com/${repo}/HEAD/${path}`,
		page: path => `https://github.com/${repo}/blob/HEAD/${path}`,
	}),
	codeberg: repo => {
		const raw = path => `https://codeberg.org/api/v1/repos/${repo}/raw/${path}`;

		return { fetch: path => raw(inAddress(path)), raw, page: raw };
	},
	gitlab: repo => ({
		fetch: path =>
			`https://gitlab.com/api/v4/projects/${encodeURIComponent(repo)}/repository/files/${encodeURIComponent(path)}/raw?ref=HEAD`,
		raw: path => `https://gitlab.com/${repo}/-/raw/HEAD/${path}`,
		page: path => `https://gitlab.com/${repo}/-/blob/HEAD/${path}`,
	}),
};

/** The readme paths to try: the one the crawl found, none when it found none, and the usual names for a record from before. */
const readmeCandidates = readme => {
	if (readme === null) return [];

	return readme === undefined ? README_NAMES : [readme];
};

/**
 * Where a repository's readme can be fetched from a page, tried in order, and where the files it links to are: raw
 * for an image, the host's own page for a link, from the readme's own directory unless the link starts at the root.
 */
export const readmeSources = (entry, readme) => {
	const hosted = README_HOSTS[entry.host ?? 'github'](entry.repo);
	const directory = readme?.includes('/') ? readme.slice(0, readme.lastIndexOf('/') + 1) : '';
	const from =
		resolve =>
		(path, { root } = {}) =>
			resolve(root ? path : `${directory}${path}`);

	return { candidates: readmeCandidates(readme).map(hosted.fetch), raw: from(hosted.raw), page: from(hosted.page) };
};

/**
 * A readme's own link, made absolute: a relative one is from the readme's own folder, and one starting with a slash
 * from the repository's root.
 */
export const readmeLink = (href, resolve) =>
	!href || href.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('//')
		? href
		: resolve(href.replace(/^\.?\/+/, ''), { root: href.startsWith('/') });

/** An image a readme shows, made absolute as its links are; one GitHub shows from a blob page is fetched from raw instead. */
export const readmeUrl = (src, resolve) =>
	readmeLink(src, resolve)?.replace(
		/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\//,
		'https://raw.githubusercontent.com/$1/',
	);

/** Images a readme shows that are not a picture of the mod: badges, buttons asking for support, chat invites. */
const NOT_A_SCREENSHOT =
	/shields\.io|badgen\.net|badge|forthebadge|\.svg($|\?)|ko-fi\.com|buymeacoffee|patreon|paypal|discord(app)?\.(com|gg)|bstats\.org|wakatime/i;

/** An image under this many pixels wide, by its own width attribute, is an icon or a button. */
const SMALLEST_SCREENSHOT = 100;

const IMAGE = /!\[[^\]]*\]\(\s*<?([^)\s>]+)|<img\b([^>]*)>/gi;

/** The pictures a readme shows of its mod, in its order, as addresses that load: at most `most` of them. */
export const screenshotsOf = (markdown, raw, most = 6) => {
	const shots = [];

	for (const [, markdownSource, tag] of markdown.replaceAll(/```[\s\S]*?```/g, '').matchAll(IMAGE)) {
		const source = markdownSource ?? tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
		const width = Number(tag?.match(/\bwidth\s*=\s*["']?(\d+)/i)?.[1] ?? Number.POSITIVE_INFINITY);
		const url = source && readmeUrl(source, raw);

		if (!url || !/^https?:/.test(url) || NOT_A_SCREENSHOT.test(url) || width < SMALLEST_SCREENSHOT) continue;
		if (!shots.includes(url)) shots.push(url);
		if (shots.length === most) break;
	}

	return shots;
};

/** Where a host lists releases with what each asset was downloaded; GitLab does not count them. */
export const collectionKey = entry => `${entry.host ?? 'github'}:${entry.repo}`;

/** A repository's key among a player's stars: GitHub names one whatever its case. */
export const starKey = entry => collectionKey(entry).toLowerCase();

/** One line that adds every collected mod; ender resolves each and what they require together. */
export const installAllCommand = (entries, { instance } = {}) =>
	[
		'ender add',
		...entries.map(entry => specFor(entry.host ?? 'github', entry.repo)),
		...(entries.some(entry => entry.fromSource) ? ['--build'] : []),
		...(instance ? ['--instance', instance] : []),
	].join(' ');

/** Bytes as a reader says them. */
export const fileSize = bytes =>
	bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const PACK_SORTS = {
	stars: 'Most stars',
	indexed: 'Most mods in the index',
	pushed: 'Pushed most recently',
	mods: 'Most mods',
	name: 'Name',
};

export const PACK_FORMATS = {
	ender: 'ender pack',
	packwiz: 'packwiz',
	mrpack: '.mrpack',
	'curseforge-instance': 'CurseForge instance',
	curseforge: 'CurseForge manifest',
};

/** How much of a pack comes from where the index reads it. */
export const PACK_JARS = { indexed: 'Every mod in the index', found: 'Every jar found' };

export const readPackQuery = search => {
	const params = new URLSearchParams(search);

	return {
		query: params.get('q') ?? '',
		minecraft: params.get('mc') || undefined,
		loader: oneOf(params.get('loader'), LOADERS),
		format: oneOf(params.get('format'), PACK_FORMATS),
		jars: oneOf(params.get('jars'), PACK_JARS),
		sort: oneOf(params.get('sort'), PACK_SORTS) ?? 'stars',
	};
};

export const writePackQuery = ({ query, minecraft, loader, format, jars, sort }) => {
	const params = new URLSearchParams();

	if (query) params.set('q', query);
	if (minecraft) params.set('mc', minecraft);
	if (loader) params.set('loader', loader);
	if (format) params.set('format', format);
	if (jars) params.set('jars', jars);
	if (sort && sort !== 'stars') params.set('sort', sort);

	const written = params.toString();

	return written ? `?${written}` : '';
};

/**
 * Whether a pack fits what was chosen: its game version, its loader, its format, how much of it comes from where the
 * index reads it, and every word typed in its name or text.
 */
export const packFits = (pack, { query = '', minecraft, loader, format, jars }) => {
	const text = `${pack.name} ${pack.repo} ${pack.description ?? ''}`.toLowerCase();

	return (
		(!minecraft || pack.minecraft === minecraft) &&
		(!loader || pack.loader === loader) &&
		(!format || pack.formats.includes(format)) &&
		(jars !== 'indexed' || pack.matched.length === pack.count) &&
		(jars !== 'found' || !pack.missing) &&
		query
			.toLowerCase()
			.split(/\s+/)
			.filter(Boolean)
			.every(word => text.includes(word))
	);
};

/** Among packs with as many stars, those read from their source come first, then Modrinth's by their downloads. */
const PACK_ORDERS = {
	stars: (a, b) =>
		(b.stars ?? 0) - (a.stars ?? 0) ||
		(a.host === 'modrinth') - (b.host === 'modrinth') ||
		(b.downloads ?? 0) - (a.downloads ?? 0),
	indexed: (a, b) => b.matched.length - a.matched.length,
	pushed: (a, b) => (b.pushed ?? '').localeCompare(a.pushed ?? ''),
	mods: (a, b) => b.count - a.count,
	name: (a, b) => a.name.localeCompare(b.name),
};

export const sortPacks = (packs, sort = 'stars') =>
	packs.toSorted((a, b) => PACK_ORDERS[sort](a, b) || a.repo.localeCompare(b.repo));

/** A pack's own page, as the router spells it. */
export const packRoute = pack => {
	const split = pack.repo.indexOf('/');

	return routeTo('pack', {
		host: pack.host ?? 'github',
		owner: pack.repo.slice(0, split),
		name: pack.repo.slice(split + 1),
	});
};

/** Where a pack's own page is. */
export const packPath = pack => hrefOf(packRoute(pack));

/** Where a pack's mod comes from: the index, when it has it, or else where its jar is. */
export const kindOf = mod => (mod.key ? 'indexed' : mod.jar);

/** The packs sharing the most of this one's indexed mods, by how much of the two together they share. */
export const similarPacks = (pack, packs, most = 6) => {
	const mine = new Set(pack.matched);

	return packs
		.filter(other => other.repo !== pack.repo || other.host !== pack.host)
		.map(other => {
			const shared = other.matched.filter(key => mine.has(key)).length;

			return { other, shared, score: shared / (mine.size + other.matched.length - shared || 1) };
		})
		.filter(({ shared }) => shared >= 3)
		.sort((a, b) => b.score - a.score || b.shared - a.shared)
		.slice(0, most);
};

/** A heading as the id it is linked by. */
export const slug = text =>
	text
		.toLowerCase()
		.trim()
		.replace(/[^\w\s-]/g, '')
		.replace(/\s+/g, '-');

/**
 * The form a player asks through for something of a mod, filled in with the mod: `fund` to pay its author, `release`
 * for a built release. The index counts each player once.
 */
export const askUrl = (entry, kind) =>
	`${REPOSITORY}/issues/new?${new URLSearchParams({ template: `${kind}.yml`, mod: `${entry.host ?? 'github'}:${entry.repo}` })}`;

/** The issues a player opened on the index naming a mod. */
export const askedUrl = (entry, login) =>
	`${REPOSITORY}/issues?${new URLSearchParams({ q: `is:issue author:${login} "${collectionKey(entry)}"` })}`;

/**
 * How many players the index has counted asking this of a mod, and its note to the author while that is open. A note
 * is a draft on the index, which its owner closes once they have reached out; that is no answer from the author, so
 * players are still asked and counted.
 */
export const askedCount = (interest, notices, entry, kind) => {
	const note = notices[collectionKey(entry)]?.[kind];

	return {
		count: interest[collectionKey(entry)]?.[kind]?.length ?? 0,
		...(note?.issue && !note.closed ? { note } : {}),
	};
};

/** A contributor's part of a repository's commits, as a whole percent, and under one as such. */
export const shareOf = (commits, total) => {
	const percent = total > 0 ? (commits / total) * 100 : 0;

	return percent < 1 ? '<1%' : `${Math.round(percent)}%`;
};

/**
 * How a contributor takes support, each named for where it leads. A page not named for them also says whose it is, as
 * when an account's FUNDING.yml sends its support to a project.
 */
export const contributorSupportOf = person =>
	supportOf(person).map(link => {
		const handle = new URL(link.url).pathname.split('/').filter(Boolean).at(-1);

		return handle && !link.url.toLowerCase().includes(person.login.toLowerCase())
			? { ...link, label: `${link.label}: ${handle}` }
			: link;
	});

/** Whether the index has counted this player asking this of a mod. */
export const hasAsked = (interest, entry, kind, login) =>
	interest[collectionKey(entry)]?.[kind]?.includes(login) ?? false;
