import { mkdir, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

import { LIBRARY_STYLESHEETS, buildClient } from '@vanilla-bean/components/app';

import { ROUTES } from '../client/route';
import { PLAIN_PAGE, RELATIONS, TILES, authorFiles, pageDataOf, pageDataScript } from '../client/pageData';
import { sameAuthor } from '../client/related';
import { aboutOf, authorPath, modPath, packRoute, pictureUrl, titleOf } from '../client/search';
import { hrefOf } from '../client/route';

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

const attribute = text =>
	String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A description cut to what a chat's preview shows, at a word. */
const brief = (text, most = 300) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '')}...`);

/**
 * The site's page as one route's own: served under `site`, and naming what it shows in the tags a chat or a search
 * engine reads from a link, since neither runs the page's script to see it.
 */
export const pageFor = (shell, site, { route, title, description, image, data, body, canonical = true }) => {
	const { pathname } = new URL(site);
	const address = new URL(route.replace(/^\//, ''), site).href;
	const tags = [
		['og:site_name', 'ender index'],
		['og:type', 'website'],
		['og:url', address],
		...(title ? [['og:title', title]] : []),
		...(description ? [['og:description', description]] : []),
		...(image ? [['og:image', image]] : []),
	];

	return shell
		.replace(/<base href="[^"]*" \/>/, `<base href="${attribute(pathname)}" />`)
		.replace(/<title>[^<]*<\/title>/, match => (title ? `<title>${attribute(title)} - ender index</title>` : match))
		.replace(/(<meta\s+name="description"\s+content=")[^"]*"/, (match, start) =>
			description ? `${start}${attribute(description)}"` : match,
		)
		.replace(/<body>\s*<\/body>/, match =>
			body ? `<body>\n\t\t<main id="${PLAIN_PAGE}">${body}</main>\n\t</body>` : match,
		)
		.replace(
			'</head>',
			`${canonical ? `\t<link rel="canonical" href="${attribute(address)}" />\n` : ''}${tags.map(([property, content]) => `\t<meta property="${property}" content="${attribute(content)}" />`).join('\n')}\n\t<meta name="twitter:card" content="summary" />\n${data ? `\t${pageDataScript(data)}\n` : ''}</head>`,
		);
};

const text = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const linkList = (heading, mods) =>
	mods.length === 0
		? ''
		: `<h2>${text(heading)}</h2><ul>${mods
				.slice(0, TILES)
				.map(mod => `<li><a href="${attribute(hrefOf(modPath(mod)))}">${text(titleOf(mod))}</a></li>`)
				.join('')}</ul>`;

/**
 * What a mod's page says in plain HTML, for a search engine that does not run its script: its name, its owner, what it
 * is, and links to the first of the mods its page relates it to and of its owner's others, along which a crawler finds
 * the next page. `relations` is as its page's data has them.
 */
export const plainModPage = (entry, listing, relations) => {
	const owner = entry.repo.split('/')[0];
	const about = aboutOf(entry);

	return [
		`<h1>${text(titleOf(entry))}</h1>`,
		`<p>By <a href="${attribute(authorPath(entry))}">${text(owner)}</a></p>`,
		...(about ? [`<p>${text(about.text)}</p>`] : []),
		...RELATIONS.map(([relation, label]) => linkList(label, relations[relation]?.tiles ?? [])),
		linkList(`More from ${owner}`, sameAuthor(entry, listing)),
	].join('');
};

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
export const sitePages = ({ shell, site, mods, packs }) => {
	const pages = new Map([['404.html', pageFor(shell, site, { route: ROUTES.mods, canonical: false })]]);
	// What the pages list, as they list it: an archived mod's page says it is not in the index, and carries nothing
	const listing = mods.filter(entry => !entry.archived);
	const found = [site];
	const add = (page, { searched = true } = {}) => {
		const route = plainRoute(page.route);

		if (!route) return;

		pages.set(fileOf(route), pageFor(shell, site, { ...page, route }));
		if (searched) found.push(new URL(route.replace(/^\//, ''), site).href);
	};

	pages.set('index.html', pageFor(shell, site, { route: ROUTES.mods }));

	for (const [route, title] of [
		[ROUTES.packs, 'Packs'],
		[ROUTES.get, 'Get ender'],
		[ROUTES.authors, 'For authors'],
		[ROUTES.findings, 'What findings mean'],
	])
		add({ route, title });

	// What only ender web on the visitor's own machine can fill
	for (const [route, title] of [
		[ROUTES.instances, 'Instances'],
		[ROUTES.mine, 'Your mods'],
	])
		add({ route, title }, { searched: false });

	for (const entry of mods) {
		// The mod's own entry and its relations, so its page needs no listing
		const data = entry.archived ? undefined : pageDataOf(entry, listing);

		add(
			{
				route: modPath(entry),
				title: titleOf(entry),
				description: aboutOf(entry) && brief(aboutOf(entry).text),
				image: pictureUrl(entry, 256),
				data,
				body: data && plainModPage(entry, listing, data.relations),
			},
			{ searched: !entry.archived },
		);
	}

	for (const pack of packs)
		if (pack.repo.split('/').length === 2)
			add({
				route: packRoute(pack),
				title: pack.name,
				description: pack.description && brief(pack.description),
				image: pictureUrl(pack, 256),
				body: `<h1>${text(pack.name)}</h1>${pack.description ? `<p>${text(pack.description)}</p>` : ''}`,
			});

	for (const [file, xml] of sitemaps(site, found)) pages.set(file, xml);

	pages.set('llms.txt', llmsText(site, { mods: listing.length, packs: packs.length }));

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

> A search for Minecraft mods and modpacks, ${count(mods)} mods and ${count(packs)} packs at the last build. Each mod is found where its source code lives on GitHub, Codeberg or GitLab, and its jars are read for their game versions, loaders, sides and dependencies and scanned for what their code can reach, shown as findings, not verdicts.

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

/**
 * sitemap.xml, naming every page a search engine should list, so one that runs no script finds pages that only the
 * site's search links to. Past SITEMAP_MOST, sitemap.xml names sitemap-1.xml and on, each holding as many.
 */
export const sitemaps = (site, addresses) => {
	const urlset = part =>
		`${XML}<urlset xmlns="${SITEMAP_SCHEMA}">\n${part.map(url => `\t<url><loc>${attribute(url)}</loc></url>`).join('\n')}\n</urlset>\n`;

	if (addresses.length <= SITEMAP_MOST) return new Map([['sitemap.xml', urlset(addresses)]]);

	const files = new Map();

	for (let start = 0; start < addresses.length; start += SITEMAP_MOST)
		files.set(`sitemap-${files.size + 1}.xml`, urlset(addresses.slice(start, start + SITEMAP_MOST)));

	const index = `${XML}<sitemapindex xmlns="${SITEMAP_SCHEMA}">\n${[...files.keys()].map(file => `\t<sitemap><loc>${attribute(new URL(file, site).href)}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`;

	return new Map([['sitemap.xml', index], ...files]);
};

const writePages = async (site, out = OUT) => {
	const shell = await Bun.file(join(out, 'index.html')).text();
	const read = async file => ((await Bun.file(join(DATA, file)).exists()) ? Bun.file(join(DATA, file)).json() : []);
	const pages = sitePages({ shell, site, mods: await read('search.json'), packs: await read('packs.json') });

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
