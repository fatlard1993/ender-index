import { mkdir, rm, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

import { LIBRARY_STYLESHEETS, buildClient } from '@vanilla-bean/components/app';

import { ABOUT_ENDER, ABOUT_INVITE, BREW, DOWNLOADS, INSTALLS, THE_ICON, THE_SCRIPT } from '../client/getEnder';
import { findingsMarkup, guideMarkup } from '../client/guide';
import { BADGE_FILE, badgeSvg } from '../client/badge';
import {
	AUTHORS_TITLE,
	FINDINGS_TITLE,
	GET_TITLE,
	HOME_TITLE,
	JOIN_TITLE,
	MOD_KIND,
	PACKS_TITLE,
	PACK_KIND,
	cardTitle,
	docNaming,
	modNaming,
	packNaming,
	pageName,
	pageTitle,
	scanned,
} from '../client/pageTitle';
import { ROUTES } from '../client/route';
import { PLAIN_PAGE, RELATIONS, TILES, authorFiles, pageDataOf, pageDataScript } from '../client/pageData';
import { packRows, rowName } from '../client/packMods';
import { originalOf, sameAuthor } from '../client/related';
import { playersCount, reportedCrashes } from '../client/crashesReported';
import { runWith } from '../client/runWith';
import {
	LOADERS,
	aboutOf,
	authorPath,
	byLevel,
	collectionKey,
	findingLabel,
	modPath,
	packRoute,
	pictureUrl,
	rangeLabel,
	titleOf,
} from '../client/search';
import { hrefOf } from '../client/route';
import { attribute, text } from '../client/markup';
import { docRoute } from '../client/repoDocs';
import {
	NOTHING_FOUND,
	RELEASE,
	byRelease,
	hostName,
	listed,
	loaderNames,
	publishedNewer,
	safetySection,
	startOf,
	versionsSection,
} from '../client/modSummary';
import { docDescription, docLinksOf, plainDocPage } from './docPages';
import { INDEXNOW_KEY, KEY_FILE, MANIFEST_FILE, fingerprint } from './indexNow';

const OUT = join(import.meta.dir, '..', 'client', 'build');
const DATA = join(import.meta.dir, '..', 'data');

/**
 * The stylesheets the library's Page links, with the fonts they name, copied beside the page. Pages
 * serves files and nothing else, so what an app server would answer from node_modules is in the build.
 */
export const copyLibraryStylesheets = async (out = OUT) => {
	for (const stylesheet of LIBRARY_STYLESHEETS) {
		const source = Bun.resolveSync(stylesheet, import.meta.dir);
		const css = await Bun.file(source).text();
		const fonts = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(([, url]) => url);

		for (const file of new Set(['', ...fonts].map(url => (url ? join(dirname(stylesheet), url) : stylesheet)))) {
			const from = join(dirname(source), relative(dirname(stylesheet), file));

			await mkdir(dirname(join(out, file)), { recursive: true });
			await Bun.write(join(out, file), Bun.file(from));
		}
	}
};

/**
 * Files the library's styles reach by a path from the page rather than through a stylesheet: the code font is declared
 * in a style the library writes at runtime.
 */
export const LIBRARY_FILES = ['@vanilla-bean/components/FontWithASyntaxHighlighter-Regular.woff2'];

export const copyLibraryFiles = async (out = OUT) => {
	const library = dirname(Bun.resolveSync('@vanilla-bean/components/package.json', import.meta.dir));

	for (const file of LIBRARY_FILES) {
		await mkdir(dirname(join(out, file)), { recursive: true });
		await Bun.write(join(out, file), Bun.file(join(library, relative('@vanilla-bean/components', file))));
	}
};

/** The most of a description a chat's preview shows. */
const DESCRIBED = 300;

/** The fewest characters of a mod's own words worth adding after the facts its description leads with. */
const ENOUGH_WORDS = 60;

/** A description cut to what a chat's preview shows, at a word. */
const brief = (text, most = DESCRIBED) =>
	text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '')}...`;

const LAUNCHER_PACKAGE = dirname(Bun.resolveSync('ender-launcher/package.json', import.meta.dir));

/** The picture a shared link to a page with none of its own shows: ender's icon, as a PNG, which every preview reads. */
export const PREVIEW_FILE = 'ender.png';

/** The badge a readme links here with, and the picture a link previews with, beside the pages. */
export const writeSiteFiles = async (out = OUT) => {
	await Bun.write(join(out, BADGE_FILE), badgeSvg());
	await Bun.write(join(out, PREVIEW_FILE), Bun.file(join(LAUNCHER_PACKAGE, 'assets', 'ender.png')));
};

// Joins the sites on this host for someone who came in by its front page, and draws nothing otherwise. The launcher serves
// these pages too, on players' own machines, which it leaves alone
const SITES = 'https://fatlard1993.github.io/';
const SITE_BAR = `<script src="${SITES}bar.js"></script>`;

/** What asks a search engine to leave a page out of its results and still follow its links to the pages that are in. */
export const UNLISTED = '<meta name="robots" content="noindex, follow" />';

/**
 * The site's page as one route's own: served under `site`, and naming what it shows in the tags a chat or a search
 * engine reads from a link, since neither runs the page's script to see it. `card` is the title and description a
 * chat shows, where they differ from a search result's.
 */
export const pageFor = (
	shell,
	site,
	{ route, title, kind, description, card, image, data, body, schema, canonical = true, listed = true },
) => {
	const { pathname } = new URL(site);
	const address = new URL(route.replace(/^\//, ''), site).href;
	const shown = { title, description, ...card };
	const tags = [
		['og:site_name', 'ender index'],
		['og:type', 'website'],
		['og:url', address],
		...(shown.title ? [['og:title', shown.title]] : []),
		...(shown.description ? [['og:description', shown.description]] : []),
		['og:image', image ?? new URL(PREVIEW_FILE, site).href],
	];

	return shell
		.replace(/<base href="[^"]*" \/>/, () => `<base href="${attribute(pathname)}" />`)
		.replace(/<title>[^<]*<\/title>/, match => (title ? `<title>${attribute(pageTitle(title, kind))}</title>` : match))
		.replace(/(<meta\s+name="description"\s+content=")[^"]*"/, (match, start) =>
			description ? `${start}${attribute(description)}"` : match,
		)
		.replace(/<body>\s*<\/body>/, match =>
			body ? `<body>\n\t\t<main id="${PLAIN_PAGE}">${body}</main>\n\t</body>` : match,
		)
		.replace(
			'</head>',
			() =>
				`${canonical ? `\t<link rel="canonical" href="${attribute(address)}" />\n` : ''}${listed ? '' : `\t${UNLISTED}\n`}${tags.map(([property, content]) => `\t<meta property="${property}" content="${attribute(content)}" />`).join('\n')}\n\t<meta name="twitter:card" content="summary" />\n${schema ? `\t${schemaScript(schema(address))}\n` : ''}${data ? `\t${pageDataScript(data)}\n` : ''}${site.startsWith(SITES) ? `\t${SITE_BAR}\n` : ''}</head>`,
		);
};

/** What a page is, as schema.org says it, for a search engine or a model to read without reading the page. */
const schemaScript = value =>
	`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...value }).replaceAll('<', '\\u003c')}</script>`;

/** What the index is, in two sentences: the home page's plain words and llms.txt's summary. */
export const ABOUT_INDEX =
	'A search for Minecraft mods and modpacks. Each mod is found where its source code lives on GitHub, Codeberg or GitLab, and its jars are read for their game versions, loaders, sides and dependencies and scanned for what their code can reach, shown as findings, not verdicts.';

const HOSTS = { github: 'github.com', codeberg: 'codeberg.org', gitlab: 'gitlab.com' };

/** Where a repository is on its host, or undefined for a pack kept elsewhere, as on Modrinth or in a gist. */
const sourceOf = ({ host = 'github', repo }) => (HOSTS[host] ? `https://${HOSTS[host]}/${repo}` : undefined);

const known = value => (value ? value : undefined);

/** A mod as schema.org's SoftwareApplication: a game's add-on, with what it runs on and where its source is. */
export const modSchema = entry => address => {
	const targets = entry.targets ?? [];
	const versions = [...new Set(targets.map(target => target.minecraft).filter(Boolean))];
	const loaders = [...new Set(targets.map(target => LOADERS[target.loader] ?? target.loader))];

	return {
		'@type': 'SoftwareApplication',
		name: titleOf(entry),
		description: known(aboutOf(entry)?.text),
		url: address,
		image: known(pictureUrl(entry, 256)),
		applicationCategory: 'GameApplication',
		applicationSubCategory: 'Minecraft mod',
		operatingSystem: 'Minecraft',
		keywords: known([...loaders, ...versions].join(', ')),
		softwareVersion: known(entry.latest?.tag),
		license: entry.license && entry.license !== 'NOASSERTION' ? entry.license : undefined,
		dateModified: known(entry.pushed),
		sameAs: known(sourceOf(entry)),
	};
};

/** One of a mod's documents as schema.org's TechArticle: what it is called, and the mod it is about. */
export const docSchema =
	(entry, { title }) =>
	address => ({
		'@type': 'TechArticle',
		headline: title,
		url: address,
		about: { '@type': 'SoftwareApplication', name: titleOf(entry), applicationCategory: 'GameApplication' },
		license: entry.license,
	});

/** A pack as schema.org's SoftwareApplication, on the one game version and loader it is made for. */
export const packSchema = pack => address => ({
	'@type': 'SoftwareApplication',
	name: pack.name,
	description: known(pack.description),
	url: address,
	applicationCategory: 'GameApplication',
	applicationSubCategory: 'Minecraft modpack',
	operatingSystem: pack.minecraft ? `Minecraft ${pack.minecraft}` : 'Minecraft',
	keywords: known(LOADERS[pack.loader] ?? pack.loader),
	softwareVersion: known(pack.version),
	dateModified: known(pack.pushed),
	sameAs: known(sourceOf(pack)),
});

const linkList = (heading, mods, most = TILES) =>
	mods.length === 0
		? ''
		: `<h2>${text(heading)}</h2><ul>${mods
				.slice(0, most)
				.map(mod => `<li><a href="${attribute(hrefOf(modPath(mod)))}">${text(titleOf(mod))}</a></li>`)
				.join('')}</ul>`;

const byStars = list => [...list].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));

const packLine = pack =>
	`<li><a href="${attribute(hrefOf(packRoute(pack)))}">${text(pack.name)}</a>${pack.minecraft ? `, Minecraft ${text(pack.minecraft)}` : ''}${pack.loader ? ` on ${text(LOADERS[pack.loader] ?? pack.loader)}` : ''}</li>`;

const PLACES = [
	[ROUTES.packs, 'Modpacks'],
	[ROUTES.get, 'Get ender, the launcher that installs them'],
	[ROUTES.findings, 'What findings mean'],
	[ROUTES.authors, 'For mod authors'],
];

/** The home page in plain HTML: what the index is, its places, and the mods and packs most starred, for a crawler to go on from. */
export const plainHomePage = (listing, packs) =>
	[
		'<h1>ender index: Minecraft mods and modpacks, found where their source lives</h1>',
		`<p>${text(ABOUT_INDEX)} ${listing.length.toLocaleString('en-US')} mods and ${packs.length.toLocaleString('en-US')} packs.</p>`,
		`<ul>${PLACES.map(([route, label]) => `<li><a href="${attribute(hrefOf(route))}">${text(label)}</a></li>`).join('')}</ul>`,
		linkList('Most starred mods', byStars(listing), 100),
		`<h2>Most starred modpacks</h2><ul>${byStars(packs).slice(0, 30).map(packLine).join('')}</ul>`,
	].join('');

/** The packs page in plain HTML: the packs most starred, each a link to its page. */
export const plainPacksPage = packs =>
	[
		'<h1>Minecraft modpacks</h1>',
		'<p>Modpacks found where they are kept, each with every mod it installs and where each comes from.</p>',
		`<ul>${byStars(packs).slice(0, 300).map(packLine).join('')}</ul>`,
	].join('');

const command = line => `<pre><code>${text(line)}</code></pre>`;

/** The Get ender page in plain HTML: what ender is, and every way to install it. */
export const plainGetPage = () =>
	[
		'<h1>Get ender</h1>',
		`<p>${text(ABOUT_ENDER)}</p>`,
		`<p>${text(THE_ICON)}</p>`,
		...Object.values(DOWNLOADS).flatMap(download => [
			`<h2>Download for ${text(download.label)}</h2>`,
			...(download.requires ? [`<p>Needs ${text(download.requires)}.</p>`] : []),
			`<ul>${download.files.map(file => `<li><a href="${attribute(file.href)}">${text(file.label)}</a></li>`).join('')}</ul>`,
			`<p>${text(download.steps)}</p>`,
		]),
		...Object.values(INSTALLS).flatMap(install => [
			`<h2>From a terminal on ${text(install.label)}</h2>`,
			command(install.command),
		]),
		`<p>${text(THE_SCRIPT)}</p>`,
		'<h2>With Homebrew</h2>',
		command(BREW),
	].join('');

/** What a link to an invite previews with, whichever pack it names, since the build cannot know which. */
export const INVITE_DESCRIPTION =
	'Someone sent you a Minecraft modpack to play together. This page lists its mods and shows how to install it with ender, a free launcher for Windows, macOS and Linux, in one command.';

/** An invite in plain HTML: which pack it names is in its address, read only by the page's script. */
export const plainJoinPage = () =>
	[
		`<h1>${text(JOIN_TITLE)}</h1>`,
		`<p>${text(ABOUT_INVITE)}</p>`,
		`<p>The pack's mods are listed here once the page's script reads the pack. To play it, <a href="${attribute(hrefOf(ROUTES.get))}">get ender</a>, then run the ender import line this page shows.</p>`,
	].join('');

/** What a pack is in one sentence: how many mods, for which game version and loader. */
export const packSentence = pack => {
	const runsOn = [pack.minecraft && `Minecraft ${pack.minecraft}`, pack.loader && (LOADERS[pack.loader] ?? pack.loader)]
		.filter(Boolean)
		.join(' on ');

	return `A modpack${pack.count ? ` of ${pack.count} mods` : ''}${runsOn ? ` for ${runsOn}` : ''}.`;
};

/** Where a pack's mods come from, each kind with how many, as its page's tabs count them. */
const packSources = pack => {
	const indexed = pack.matched?.length ?? 0;
	const [modrinth, curseforge, none] = [pack.fromModrinth ?? 0, pack.fromCurseforge ?? 0, pack.missing ?? 0];

	return [
		[indexed, 'in the index'],
		[modrinth, 'from Modrinth'],
		[curseforge, 'from CurseForge'],
		[(pack.count ?? 0) - indexed - modrinth - curseforge - none, "by the pack's own link"],
		[none, 'with no download'],
	]
		.filter(([count]) => count > 0)
		.map(([count, from]) => `${count} ${from}`);
};

/** A pack's description: what it is, then that its page lists every mod and where each comes from, then its own words. */
export const packDescription = pack => {
	const sources = packSources(pack);
	const facts = [
		packSentence(pack),
		...(pack.count > 0
			? [`Every mod in it, A to Z, with where each comes from${sources.length > 0 ? `: ${listed(sources)}` : ''}.`]
			: []),
	].join(' ');
	const room = DESCRIBED - facts.length - 1;

	return pack.description && room >= ENOUGH_WORDS ? `${facts} ${brief(pack.description, room)}` : brief(facts);
};

const ROW_SOURCES = {
	indexed: "from its author's releases",
	modrinth: 'from Modrinth',
	curseforge: 'from CurseForge',
	link: "by the pack's own link",
	none: 'no download',
};

/**
 * A row of a pack's list: the mod, a link to its page where the index has it, and where its jar comes from; a mod whose
 * repository its author archived, whose page says it is not in the index, by its source.
 */
const packRow = row => {
	const name = text(rowName(row));

	if (row.indexed?.archived)
		return `<li>${name}, its repository archived by its author${sourceOf(row.indexed) ? `, <a href="${attribute(sourceOf(row.indexed))}">its source</a>` : ''}</li>`;

	const called = row.indexed ? `<a href="${attribute(hrefOf(modPath(row.indexed)))}">${name}</a>` : name;
	const source = !row.indexed && row.mod.source ? `, <a href="${attribute(row.mod.source)}">its source</a>` : '';

	return `<li>${called}, ${text(ROW_SOURCES[row.source] ?? row.source)}${source}</li>`;
};

const aToZ = rows => rows.toSorted((a, b) => rowName(a).localeCompare(rowName(b), undefined, { sensitivity: 'base' }));

/**
 * A pack's page in plain HTML: what it is and what it runs on, then every mod it installs A to Z, each with where its
 * jar comes from and a link to its page where the index has it, as a search for what is in the pack asks. A pack read
 * from the listing alone, with no mods of its own, lists those the index has.
 */
export const plainPackPage = (pack, byKey) => {
	const source = sourceOf(pack);
	const rows = packRows({ ...pack, mods: pack.mods ?? (pack.matched ?? []).map(key => ({ key })) }, byKey).filter(
		row => !row.mod.key || row.indexed,
	);
	const named = rows.filter(row => rowName(row));
	const mods = aToZ(named.filter(row => !row.mod.kind));
	const extras = aToZ(named.filter(row => row.mod.kind));
	const unnamed = rows.length - named.length;

	return [
		`<h1>${text(pack.name)}</h1>`,
		...(pack.description ? [`<p>${text(pack.description)}</p>`] : []),
		`<p>${text(packSentence(pack))}${source ? ` Its source is <a href="${attribute(source)}">${text(pack.repo)}</a>.` : ''}</p>`,
		...(mods.length > 0
			? [
					`<h2>${text(`What mods are in ${pack.name}?`)}</h2>`,
					'<p>Every mod it installs, A to Z, with where each jar comes from.</p>',
					`<ul>${mods.map(packRow).join('')}</ul>`,
				]
			: []),
		...(unnamed > 0 ? [`<p>${text(`And ${unnamed} more the pack names only by number on CurseForge.`)}</p>`] : []),
		...(extras.length > 0
			? ['<h2>Its resource and shader packs</h2>', `<ul>${extras.map(packRow).join('')}</ul>`]
			: []),
	].join('');
};

/** The game versions a description names before counting the rest. */
const VERSIONS_NAMED = 3;

/**
 * The game versions a mod's jars name, each range as its page's versions say it, newest first and the rest counted,
 * so nothing between two ranges reads as covered; undefined for none.
 */
export const versionSpan = targets => {
	const ranges = [...new Set(targets.flatMap(target => rangeLabel(target.minecraft).split(', ')))]
		.filter(range => RELEASE.test(range))
		.toSorted((a, b) => byRelease(startOf(b), startOf(a)));

	if (ranges.length === 0) return undefined;

	const older = ranges.length - VERSIONS_NAMED;

	return older > 0
		? `Minecraft ${ranges.slice(0, VERSIONS_NAMED).join(', ')} and ${older} older`
		: `Minecraft ${listed(ranges)}`;
};

/** What the latest jars' scan found, by the names the listing gives them: whose secrets first, then the most serious. */
const foundIn = latest => [
	...(latest.secrets ?? []).map(store => `secrets:${store}`),
	...byLevel([...(latest.capabilities ?? []), ...(latest.warnings ?? [])]),
];

const knownBadSentence = latest =>
	(latest.knownBad ?? []).length > 0
		? `Its latest jar is on the index's known-bad list: ${latest.knownBad.join(', ')}.`
		: undefined;

/** What a scan of its latest jars found, as one sentence of findings, never a verdict. */
const findingsSentence = latest => {
	const found = foundIn(latest);

	return [
		knownBadSentence(latest),
		found.length === 0
			? NOTHING_FOUND
			: `A scan of its latest jar finds that it ${listed(found.map(findingLabel))}: findings, not verdicts.`,
	]
		.filter(Boolean)
		.join(' ');
};

/** A mod by the key the index keeps it under, called by its title where the listing has it. */
const calledBy = (key, listing) => {
	const found = listing.find(entry => collectionKey(entry) === key);

	return found ? titleOf(found) : key.slice(key.indexOf(':') + 1);
};

/** What ender players reported of its crashes, a sentence each, with where the reports are. */
const crashLines = (crashed, listing) => [
	...(crashed.alone
		? [{ said: `${playersCount(crashed.alone.players)} reported crashing with it.`, url: crashed.alone.url }]
		: []),
	...crashed.together.map(pair => ({
		said: `${playersCount(pair.players)} reported it crashing beside ${calledBy(pair.other, listing)}.`,
		url: pair.url,
	})),
];

/**
 * A scanned mod's description, in facts a search answers with: who made it and what it runs on, what its latest jar's
 * code can reach, what ender players reported of its crashes and run it with, then its own words.
 */
export const modDescription = (entry, listing, { crashed, together = [] } = {}) => {
	const targets = entry.targets ?? [];
	const span = versionSpan(targets);
	const runsOn = [listed(loaderNames(targets)), span && `${span} on ${hostName(entry)}`].filter(Boolean).join(', ');
	const facts = [
		`${titleOf(entry)} by ${entry.repo.split('/')[0]}, a Minecraft mod${runsOn ? ` for ${runsOn}` : ''}.`,
		findingsSentence(entry.latest),
		...(crashed ? crashLines(crashed, listing).map(line => line.said) : []),
		...(together.length > 0
			? [`Ender players run it with ${listed(together.slice(0, 3).map(pair => titleOf(pair.other)))}.`]
			: []),
	].join(' ');
	const room = DESCRIBED - facts.length - 1;

	return aboutOf(entry) && room >= ENOUGH_WORDS ? `${facts} ${brief(aboutOf(entry).text, room)}` : brief(facts);
};

/**
 * A scanned mod's description on the card a chat shows of its link: its own words, then what it runs on. Its scan is
 * left to its page, but for a known-bad jar, which is said first.
 */
export const cardDescription = entry => {
	const targets = entry.targets ?? [];
	const runsOn = [listed(loaderNames(targets)), !publishedNewer(entry) && versionSpan(targets)].filter(Boolean);
	const facts = `A Minecraft mod by ${entry.repo.split('/')[0]}${runsOn.length > 0 ? ` for ${runsOn.join(', ')}` : ''}.`;
	const warning = knownBadSentence(entry.latest);
	const room = DESCRIBED - [warning, facts].filter(Boolean).join(' ').length - 2;
	const words = aboutOf(entry) && room >= ENOUGH_WORDS ? brief(aboutOf(entry).text.trim(), room) : undefined;

	return [warning, words && (/[.!?]$/.test(words) ? words : `${words}.`), facts].filter(Boolean).join(' ');
};

/** A mod's description where it has no scan to tell of: its own words, or who made it. */
const plainDescription = entry =>
	aboutOf(entry) ? brief(aboutOf(entry).text) : `${titleOf(entry)}, a Minecraft mod by ${entry.repo.split('/')[0]}.`;

const crashSection = (crashed, name, listing) =>
	[
		`<h2>${text(`${name} crashes`)}</h2>`,
		...crashLines(crashed, listing).map(
			line => `<p>${text(line.said)} <a href="${attribute(line.url)}">The reports</a></p>`,
		),
		"<p>Players' reports from ender crash --share, not what the mod declares.</p>",
	].join('');

const togetherSection = (together, name) =>
	[
		`<h2>${text(`What ender players run with ${name}`)}</h2>`,
		`<ul>${together
			.map(
				({ other, players, hours }) =>
					`<li><a href="${attribute(hrefOf(modPath(other)))}">${text(titleOf(other))}</a>, ${text(hours > 0 ? `${players} players, up to ${hours} hours together` : `${players} players`)}</li>`,
			)
			.join('')}</ul>`,
		"<p>Suggested by players who play them together, not declared by either mod's author.</p>",
	].join('');

/**
 * What a mod's page says in plain HTML, for a search engine that does not run its script: its name, its owner, what it
 * is, then under a heading as it is searched for each thing the index knows of it that a mod's pages elsewhere do not
 * say, and links to the first of the mods its page relates it to and of its owner's others, along which a crawler finds
 * the next page. `docs` are its documents with pages of their own; `relations` is as its page's data has them; `crashed` and `together` are what players report, as the
 * build reads them.
 */
export const plainModPage = (entry, listing, relations, { crashed, together = [], docs = [] } = {}) => {
	const owner = entry.repo.split('/')[0];
	const about = aboutOf(entry);
	const name = titleOf(entry);

	return [
		`<h1>${text(name)}</h1>`,
		`<p>By <a href="${attribute(authorPath(entry))}">${text(owner)}</a></p>`,
		...(about ? [`<p>${text(about.text)}</p>`] : []),
		docLinksOf(entry, docs),
		...(scanned(entry) ? [safetySection(entry, name)] : []),
		...(crashed ? [crashSection(crashed, name, listing)] : []),
		versionsSection(entry, name),
		...(together.length > 0 ? [togetherSection(together, name)] : []),
		...RELATIONS.map(([relation, label]) =>
			linkList(relation === 'alike' ? `Mods like ${name}` : label, relations[relation]?.tiles ?? []),
		),
		linkList(`More from ${owner}`, sameAuthor(entry, listing)),
	].join('');
};

/**
 * The least a mod has to have drawn for its page to be worth a search engine listing: a star, or as many downloads of
 * its releases. A page for a mod no one has starred, downloaded, packed, depended on or reported lowers how a search
 * engine rates every page of the site, and few searches would find it.
 */
export const SOUGHT = { stars: 1, downloads: 100 };

/**
 * How many stars a copy of a mod the index has, a fork or a mod with its name, needs to be listed beside it, unless a
 * pack installs it or a mod needs it: a following of its own, as a port to another loader has.
 */
export const OWN_FOLLOWING = 10;

/** The names a mod keeps from the template or the tutorial it was started from, which a search for it never asks. */
const TEMPLATE_NAME = /^(?:(?:tutorial|example|template|test|first|my|mc course)\s?mod|addon template)$/i;

/** Whether a mod is named as its template left it: a template's name, or only placeholders its build never filled. */
const templateNamed = entry => {
	const names = (entry.latest?.mods ?? []).map(mod => mod.name ?? mod.id).filter(Boolean);

	return TEMPLATE_NAME.test(titleOf(entry)) || (names.length > 0 && names.every(name => name.includes('${')));
};

/**
 * Whether a mod's page is worth a search engine listing: not named as its template left it, and sought by someone, as
 * stars, downloads, a pack installing it, a mod needing it, or what ender players report of it. What it says of
 * itself does not count: its words, its scan, or the mods it declares it works with or not, with no one using it,
 * make a page no search finds. A copy of a mod the index has with more stars, `original`, is listed only with a
 * following of its own. `relations` is as its page's data has them; `crashed` and `together` are what players report,
 * as the build reads them. A rebuild that finds any of these lists it again.
 */
export const searchedFor = (entry, relations, { crashed, together = [], original } = {}) =>
	!templateNamed(entry) &&
	(!original || (entry.stars ?? 0) >= OWN_FOLLOWING || entry.packs > 0 || entry.usedBy > 0) &&
	((entry.stars ?? 0) >= SOUGHT.stars ||
		(entry.downloads ?? 0) >= SOUGHT.downloads ||
		entry.packs > 0 ||
		entry.usedBy > 0 ||
		relations.needed?.count > 0 ||
		Boolean(crashed) ||
		together.length > 0);

/** Where a route's page is in the build: a path with no extension is served from its .html file. */
const fileOf = route => `${route.replace(/^\//, '')}.html`;

/** The plain path a route is at, or undefined when a part of it would have to be escaped to be one. */
const plainRoute = route => (route.split('/').every(part => part === decodeURIComponent(part)) ? route : undefined);

/**
 * Every page the site has a link to, each its own file, for GitHub Pages: it serves files and nothing else, so a mod's
 * link answers with a page naming the mod. A route with no page of its own, as a mod listed since, is answered by
 * 404.html, the site as it is, which shows the route all the same. Each page names its own address as canonical, since
 * Pages answers it with and without .html; 404.html names none, since it stands in for every page that has no file.
 */
export const sitePages = ({ shell, site, mods, packs, crashes = {}, suggestions = {}, docs = new Map() }) => {
	const pages = new Map([['404.html', pageFor(shell, site, { route: ROUTES.mods, canonical: false })]]);
	// What the pages list, as they list it: an archived mod's page says it is not in the index, and carries nothing
	const listing = mods.filter(entry => !entry.archived);
	const found = [{ url: site }];
	const prints = {};
	const print = (route, { title, kind, description, image, body, schema }) => {
		const path = route.replace(/^\//, '');

		prints[path] = fingerprint({ title, kind, description, image, body, schema: schema?.(new URL(path, site).href) });
	};
	const add = (page, { searched = true } = {}) => {
		const route = plainRoute(page.route);

		if (!route) return;

		pages.set(fileOf(route), pageFor(shell, site, { ...page, route, listed: searched }));
		if (searched) {
			found.push({ url: new URL(route.replace(/^\//, ''), site).href, lastmod: page.lastmod });
			print(route, page);
		}
	};

	const paged = packs.filter(pack => pack.repo.split('/').length === 2);
	const archivedToo = new Map(mods.map(entry => [`${entry.host ?? 'github'}:${entry.repo}`, entry]));

	const listedAt = new Map(listing.map(entry => [collectionKey(entry).toLowerCase(), entry]));

	const home = {
		route: ROUTES.mods,
		title: HOME_TITLE,
		description: ABOUT_INDEX,
		body: plainHomePage(listing, paged),
		schema: address => ({ '@type': 'WebSite', name: 'ender index', url: address, description: ABOUT_INDEX }),
	};

	pages.set('index.html', pageFor(shell, site, home));
	print(ROUTES.mods, home);

	for (const [route, title, description, body] of [
		[
			ROUTES.packs,
			PACKS_TITLE,
			'Minecraft modpacks found where they are kept, each with every mod it installs and where each comes from.',
			plainPacksPage(paged),
		],
		[ROUTES.get, GET_TITLE, ABOUT_ENDER, plainGetPage()],
		[
			ROUTES.authors,
			AUTHORS_TITLE,
			'How a Minecraft mod gets into ender index, what its page shows, and how its author changes what the index says, from nothing more than the repository.',
			guideMarkup(),
		],
		[
			ROUTES.findings,
			FINDINGS_TITLE,
			"What each finding on a Minecraft mod's jar means: what its code can reach beyond the game, how common that is, and when to look closer.",
			findingsMarkup(),
		],
	])
		add({ route, title, description, body });

	add(
		{ route: ROUTES.join, title: JOIN_TITLE, description: INVITE_DESCRIPTION, body: plainJoinPage() },
		{ searched: false },
	);

	// What only ender web on the visitor's own machine can fill
	for (const [route, title] of [
		[ROUTES.instances, 'Instances'],
		[ROUTES.mine, 'Your mods'],
	])
		add({ route, title }, { searched: false });

	for (const entry of mods) {
		// The mod's own entry and its relations, so its page needs no listing
		const data = entry.archived ? undefined : pageDataOf(entry, listing);
		const known = data && {
			crashed: reportedCrashes(crashes, collectionKey(entry)),
			together: runWith(suggestions, collectionKey(entry)),
		};

		const searched =
			Boolean(data) && searchedFor(entry, data.relations, { ...known, original: originalOf(entry, listing) });
		// Words the crawl kept of its documents, whose pages are written only for a mod whose own is worth finding
		const words = searched ? (docs.get(collectionKey(entry)) ?? []) : [];

		add(
			{
				route: modPath(entry),
				lastmod: entry.fromSource ? entry.pushed : (entry.latest?.published ?? entry.pushed),
				...(data ? modNaming(entry, data) : { title: titleOf(entry), kind: MOD_KIND }),
				description: data && scanned(entry) ? modDescription(entry, listing, known) : plainDescription(entry),
				card: {
					title: cardTitle(pageName(entry, data), MOD_KIND),
					...(data && scanned(entry) ? { description: cardDescription(entry) } : {}),
				},
				image: pictureUrl(entry, 256),
				data,
				body: data && plainModPage(entry, listing, data.relations, { ...known, docs: words }),
				schema: data && modSchema(entry),
			},
			{ searched },
		);

		for (const doc of words)
			add({
				route: docRoute(entry, doc.path),
				...docNaming(entry, doc.title),
				description: docDescription(entry, doc),
				image: pictureUrl(entry, 256),
				body: plainDocPage(entry, doc, words, listedAt),
				schema: docSchema(entry, doc),
			});
	}

	for (const pack of paged)
		add({
			route: packRoute(pack),
			lastmod: pack.pushed,
			...packNaming(pack),
			description: packDescription(pack),
			card: { title: cardTitle(pack.name, PACK_KIND) },
			image: pictureUrl(pack, 256),
			body: plainPackPage(pack, archivedToo),
			schema: packSchema(pack),
		});

	for (const [file, xml] of sitemaps(site, found)) pages.set(file, xml);

	pages.set('llms.txt', llmsText(site, { mods: listing.length, packs: paged.length }));
	pages.set(MANIFEST_FILE, JSON.stringify(prints));
	pages.set(KEY_FILE, INDEXNOW_KEY);

	return pages;
};

/**
 * The site in brief for a language model's tools, as llmstxt.org proposes: a markdown file at the site's own path,
 * what it is, then its pages and its data, each a link.
 */
export const llmsText = (site, { mods, packs }) => {
	const at = route => new URL(route.replace(/^\//, ''), site).href;
	const count = number => number.toLocaleString('en-US');

	return `# ender index

> ${ABOUT_INDEX} ${count(mods)} mods and ${count(packs)} packs at the last build.

Every mod has a page at \`mod/<host>/<owner>/<repo>\` and every pack at \`pack/<host>/<owner>/<repo>\`, under ${site}: its title and description in the page's head, its readme, releases, findings, the packs that install it, and its contributors with how each takes support.

## Pages

- [Search](${at(ROUTES.mods)}): every mod, by name, theme or author, filtered by Minecraft version, loader and side
- [Packs](${at(ROUTES.packs)}): modpacks, each with every mod it installs and where each comes from
- [What findings mean](${at(ROUTES.findings)}): each thing a jar's code can reach, in plain words, for players and authors
- [For authors](${at(ROUTES.authors)}): how a mod gets in, and how its author changes what the index says
- [Get ender](${at(ROUTES.get)}): the launcher that installs from the index

## Data

- [The listing](${at('search.json')}): a JSON array, one summary per mod, as the search reads it
- [Sitemap](${at('sitemap.xml')}): the address of every mod and pack page
- [What the data holds](https://github.com/fatlard1993/ender-index/blob/main/docs/data.md): each file the index keeps and what it records

## Optional

- [ender](https://github.com/fatlard1993/ender-launcher): the launcher, whose \`ender search\` ranks the same way
- [The index's source](https://github.com/fatlard1993/ender-index)
`;
};

/** The most addresses one sitemap may hold, as sitemaps.org sets it; past it, a sitemap names the sitemaps holding them. */
export const SITEMAP_MOST = 50_000;

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const SITEMAP_SCHEMA = 'http://www.sitemaps.org/schemas/sitemap/0.9';

/** A date as a sitemap's lastmod gives it, the day alone; undefined for none, or one that is no date. */
export const dayOf = time =>
	time && !Number.isNaN(Date.parse(time)) ? new Date(time).toISOString().slice(0, 10) : undefined;

/**
 * sitemap.xml, naming every page a search engine should list, so one that runs no script finds pages that only the
 * site's search links to, each `{ url, lastmod }` with the day it last changed where that is known, for a search
 * engine to read again what changed first. Past SITEMAP_MOST, sitemap.xml names sitemap-1.xml and on, each holding as
 * many.
 */
export const sitemaps = (site, addresses) => {
	const entry = ({ url, lastmod }) =>
		`\t<url><loc>${attribute(url)}</loc>${dayOf(lastmod) ? `<lastmod>${dayOf(lastmod)}</lastmod>` : ''}</url>`;
	const urlset = part => `${XML}<urlset xmlns="${SITEMAP_SCHEMA}">\n${part.map(entry).join('\n')}\n</urlset>\n`;

	if (addresses.length <= SITEMAP_MOST) return new Map([['sitemap.xml', urlset(addresses)]]);

	const files = new Map();

	for (let start = 0; start < addresses.length; start += SITEMAP_MOST)
		files.set(`sitemap-${files.size + 1}.xml`, urlset(addresses.slice(start, start + SITEMAP_MOST)));

	const index = `${XML}<sitemapindex xmlns="${SITEMAP_SCHEMA}">\n${[...files.keys()].map(file => `\t<sitemap><loc>${attribute(new URL(file, site).href)}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`;

	return new Map([['sitemap.xml', index], ...files]);
};

/** Where the index keeps each pack's page, with every mod it names, by its host, as ender web reads it. */
const PACK_PAGE_DIRECTORIES = { gist: 'gist/', modrinth: 'modrinth.com/' };

/** Each pack with every mod it names, from its pack page beside the listing, which names only those the index has. */
const withTheirMods = packs =>
	Promise.all(
		packs.map(async pack => {
			const page = Bun.file(join(DATA, 'pack-pages', `${PACK_PAGE_DIRECTORIES[pack.host] ?? ''}${pack.repo}.json`));

			return (await page.exists()) ? { ...pack, mods: (await page.json()).mods } : pack;
		}),
	);

/** The words the crawl kept of each mod's documents, by the mod's key; none before a crawl has kept any. */
export const readWords = async (data = DATA) => {
	const words = new Map();

	if (!(await stat(join(data, 'docs')).catch(() => undefined))) return words;

	for await (const found of new Bun.Glob('*/*.json').scan(join(data, 'docs')))
		words.set(`github:${found.replace(/\.json$/, '')}`, (await Bun.file(join(data, 'docs', found)).json()).docs);

	return words;
};

const writePages = async (site, out = OUT) => {
	const shell = await Bun.file(join(out, 'index.html')).text();
	const read = async file => ((await Bun.file(join(DATA, file)).exists()) ? Bun.file(join(DATA, file)).json() : []);
	const pages = sitePages({
		shell,
		site,
		mods: await read('search.json'),
		packs: await withTheirMods(await read('packs.json')),
		crashes: await read('crashes.json'),
		suggestions: await read('suggestions.json'),
		docs: await readWords(),
	});

	for (const [file, html] of pages) await Bun.write(join(out, file), html);

	return pages.size;
};

/** Each owner's mods as tiles beside the pages, for a mod page's More from tab and its contributors' counts. */
const writeAuthors = async (out = OUT) => {
	const listing = (await Bun.file(join(DATA, 'search.json')).json()).filter(entry => !entry.archived);
	const files = authorFiles(listing);

	await rm(join(out, 'authors'), { recursive: true, force: true });

	for (const [file, tiles] of files) await Bun.write(join(out, file), JSON.stringify(tiles));

	return files.size;
};

/**
 * The listing, beside the pages GitHub Pages serves, so the site's visitors are served it from Pages and not from where
 * the index's data is, which every launcher reads; as old as the build, which follows each crawl.
 */
export const copyListing = async (out = OUT) => {
	const listing = Bun.file(join(DATA, 'search.json'));

	if (await listing.exists()) await Bun.write(join(out, 'search.json'), listing);
};

if (import.meta.main) {
	const [flag, site] = process.argv.slice(2);

	if (flag !== undefined && (flag !== '--pages' || !URL.canParse(site))) {
		console.error('bun scripts/buildSite.js [--pages <the address the site is served at, as https://x.github.io/y/>]');
		process.exit(2);
	}

	const { success, logs } = await buildClient({ publicPath: '' });

	if (!success) {
		for (const log of logs) console.error(log);

		process.exit(1);
	}

	await copyLibraryStylesheets();
	await copyLibraryFiles();
	await writeSiteFiles();

	console.log(`Built the search page into ${OUT}`);

	if (site) {
		console.log(`Wrote ${await writePages(site)} pages for ${site}, one a mod, pack and place`);
		console.log(`Wrote ${await writeAuthors()} authors' mods beside them`);
		await copyListing();
	} else {
		// One a Pages build left would be read in place of the index's, by ender web serving this checkout's build
		await rm(join(OUT, 'search.json'), { force: true });
		await rm(join(OUT, 'authors'), { recursive: true, force: true });
	}
}
