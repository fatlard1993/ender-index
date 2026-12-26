import { describe, expect, test } from 'bun:test';

import {
	SITEMAP_MOST,
	cardDescription,
	modDescription,
	plainModPage,
	searchedFor,
	sitePages,
	sitemaps,
	versionSpan,
} from '../scripts/buildSite';
import { pageDataOf } from '../client/pageData';
import { newestVersion } from '../client/modSummary';
import { modHeadline, packTitle } from '../client/pageTitle';
import { ROUTES, addressOf, followsHere, hashRoute, hrefOf, routeOf, routeTo, underMod } from '../client/route';

const SITE = 'https://fatlard1993.github.io/ender-index/';

describe("the site's pages", () => {
	test('are paths under the base, wherever the site is served', () => {
		expect(routeOf({ pathname: '/ender-index/mod/github/a/b' }, '/ender-index/')).toBe('/mod/github/a/b');
		expect(routeOf({ pathname: '/ender-index/' }, '/ender-index/')).toBe('/');
		expect(routeOf({ pathname: '/packs' }, '/')).toBe('/packs');
		expect(routeOf({ pathname: '/ender-index/index.html' }, '/ender-index/')).toBe('/');
		expect(routeOf({ pathname: '/ender-index/mod/github/a/b/docs/index' }, '/ender-index/')).toBe(
			'/mod/github/a/b/docs/index',
		);
		expect(addressOf('/mod/github/a/b', '?mc=26.3', '/ender-index/')).toBe('/ender-index/mod/github/a/b?mc=26.3');
		expect(new URL(hrefOf('/packs'), `https://x.example${'/ender-index/'}`).pathname).toBe('/ender-index/packs');
	});

	test("tell a mod's document from the mod, however deep it is", () => {
		expect(underMod('/mod/github/a/b')).toEqual({ mod: '/mod/github/a/b' });
		expect(underMod('/mod/github/a/b/')).toEqual({ mod: '/mod/github/a/b' });
		expect(underMod('/mod/github/a/b/docs/c%20d/e')).toEqual({ mod: '/mod/github/a/b', doc: 'docs/c%20d/e' });
		expect(underMod('/pack/github/a/b')).toBeUndefined();
		expect(underMod('/')).toBeUndefined();
	});

	test('take an address shared before they were paths to the page it named', () => {
		expect(hashRoute('#/mod/github/fatlard1993/armor-hud')).toBe('/mod/github/fatlard1993/armor-hud');
		expect(hashRoute('#/packs?query=a')).toBe('/packs');
		expect(hashRoute('#top')).toBeUndefined();
		expect(hashRoute('')).toBeUndefined();
	});

	test('follow a press on a link to one of them here, keeping the search, and leave a browser its own presses', () => {
		const press = (change = {}) => ({ button: 0, defaultPrevented: false, ...change });
		const link = (href, attributes = {}) => ({
			href: new URL(href, 'https://x.example/ender-index/').href,
			target: attributes.target ?? '',
			getAttribute: () => href,
			hasAttribute: name => name in attributes,
		});
		const at = { origin: 'https://x.example', search: '?q=hud' };
		const follows = (event, anchor) => followsHere(event, anchor, at, '/ender-index/');

		expect(follows(press(), link('./mod/github/a/b'))).toBe(true);
		expect(follows(press(), link('./?q=hud'))).toBe(true);
		expect(follows(press(), link('./?tag=ship'))).toBe(false);
		expect(follows(press({ ctrlKey: true }), link('./packs'))).toBe(false);
		expect(follows(press({ button: 1 }), link('./packs'))).toBe(false);
		expect(follows(press(), link('./packs', { target: '_blank' }))).toBe(false);
		expect(follows(press(), link('./pack.json', { download: '' }))).toBe(false);
		expect(follows(press(), link('https://github.com/a/b'))).toBe(false);
		expect(follows(press(), link('/elsewhere/'))).toBe(false);
		expect(follows(press(), link('#readme-install'))).toBe(false);
	});
});

describe('the pages GitHub Pages serves', () => {
	const shell = [
		'<title>ender index</title>',
		'<base href="/" />',
		'<meta name="description" content="Minecraft mods." />',
		'</head>',
		'<body></body>',
	].join('\n');
	const mod = {
		repo: 'fatlard1993/armor-hud',
		host: 'github',
		stars: 3,
		description: 'Your armor beside the hotbar, "shaking" when hit & more.',
		icon: 'abc.png',
		latest: { mods: [{ name: 'Armor HUD' }] },
	};
	const pages = sitePages({
		shell,
		site: SITE,
		mods: [
			mod,
			{ repo: 'fatlard1993/zoom', host: 'github', latest: { mods: [{ name: 'Zoom <Plus>' }] } },
			{ repo: 'group/sub/odd name', host: 'gitlab' },
			{ repo: 'old/gone', host: 'github', archived: true },
		],
		packs: [
			{
				repo: 'a/pack',
				host: 'github',
				name: 'A Pack </script>',
				minecraft: '1.21.1',
				loader: 'neoforge',
				count: 5,
				matched: ['github:fatlard1993/armor-hud'],
				fromModrinth: 1,
				fromCurseforge: 2,
				missing: 1,
				mods: [
					{ name: 'armor-hud', key: 'github:fatlard1993/armor-hud' },
					{ name: 'zeta', jar: 'curseforge', curseforge: 1 },
					{ name: 'Beta', jar: 'none' },
					{ jar: 'curseforge', curseforge: '462128' },
					{
						name: 'Ad Astra',
						source: 'https://github.com/terrarium-earth/Ad-Astra',
						jar: 'modrinth',
						modrinth: 'ad-astra',
					},
				],
				extras: [{ kind: 'shaderpacks', name: 'Complementary', jar: 'modrinth', modrinth: 'complementary' }],
			},
			{ repo: 'b/empty', host: 'github', name: 'Empty', count: 0, matched: [], mods: [] },
			{ repo: 'abc123', host: 'gist', name: 'Gist' },
		],
	});

	test("name what a mod's link shows, in the tags a chat's preview reads", () => {
		const page = pages.get('mod/github/fatlard1993/armor-hud.html');

		expect(page).toContain('<title>Armor HUD - Minecraft mod - ender index</title>');
		expect(page).toContain('<base href="/ender-index/" />');
		expect(page).toContain('content="Your armor beside the hotbar, &quot;shaking&quot; when hit &amp; more."');
		expect(page).toContain(`<meta property="og:url" content="${SITE}mod/github/fatlard1993/armor-hud" />`);
		expect(page).toContain(
			'<meta property="og:image" content="https://raw.githubusercontent.com/fatlard1993/ender-index/data/icons/abc.png" />',
		);
		expect(pages.get('pack/github/a/pack.html')).toContain(
			'<meta property="og:title" content="A Pack &lt;/script&gt; - Minecraft modpack" />',
		);
	});

	test('sum the site up for language models in llms.txt, its counts those the pages list and each link one the site has', () => {
		const llms = pages.get('llms.txt');

		expect(llms).toStartWith('# ender index\n\n> A search for Minecraft mods and modpacks.');
		expect(llms).toContain('3 mods and 2 packs at the last build.');

		const own = llms.match(/(?<=\]\()https:\/\/fatlard1993\.github\.io\/ender-index\/[^)]*/g);
		const served = new Set([
			SITE,
			...[...pages.keys()].map(file => `${SITE}${file.replace(/\.html$/, '')}`),
			`${SITE}search.json`,
		]);

		expect(own.length).toBe(7);
		for (const link of own) expect(served).toContain(link);
	});

	test('say in plain HTML what every page holds, for a crawler that runs no script', () => {
		const plain = file => pages.get(file).match(/<main id="plain-page">(.*)<\/main>/s)?.[1] ?? '';

		expect(pages.get('index.html')).toContain('<title>Search Minecraft mods and modpacks - ender index</title>');
		expect(plain('index.html')).toContain('<h1>ender index: Minecraft mods and modpacks');
		expect(plain('index.html')).toContain('<a href="./mod/github/fatlard1993/armor-hud">Armor HUD</a>');
		expect(plain('index.html')).toContain('<a href="./packs">Modpacks</a>');
		expect(plain('packs.html')).toContain(
			'<a href="./pack/github/a/pack">A Pack &lt;/script&gt;</a>, Minecraft 1.21.1 on NeoForge',
		);
		expect(plain('packs.html')).not.toContain('Gist');
		expect(plain('get.html')).toContain('install.sh | sh</code></pre>');
		expect(plain('get.html')).toContain('brew install fatlard1993/tap/ender');
		expect(plain('findings.html')).toMatch(/<h[12] id=/);
		expect(plain('authors.html')).toMatch(/<h[12] id=/);

		const pack = plain('pack/github/a/pack.html');

		expect(pack).toContain('A modpack of 5 mods for Minecraft 1.21.1 on NeoForge.');
		expect(pack).toContain('<a href="https://github.com/a/pack">a/pack</a>');
	});

	test("title a pack's page as the list of its mods it is, and say every one A to Z with where it comes from", () => {
		const pack = pages.get('pack/github/a/pack.html');

		expect(pack).toContain('<title>A Pack &lt;/script&gt; mod list: every mod in it, A to Z - ender index</title>');
		expect(pack).toContain(
			'<meta name="description" content="A modpack of 5 mods for Minecraft 1.21.1 on NeoForge. Every mod in it, A to Z, with where each comes from: 1 in the index, 1 from Modrinth, 2 from CurseForge and 1 with no download." />',
		);
		expect(pack).toContain(
			'<h2>What mods are in A Pack &lt;/script&gt;?</h2><p>Every mod it installs, A to Z, with where each jar comes from.</p><ul><li>Ad Astra, from Modrinth, <a href="https://github.com/terrarium-earth/Ad-Astra">its source</a></li><li><a href="./mod/github/fatlard1993/armor-hud">Armor HUD</a>, from its author\'s releases</li><li>Beta, no download</li><li>zeta, from CurseForge</li></ul><p>And 1 more the pack names only by number on CurseForge.</p><h2>Its resource and shader packs</h2><ul><li>Complementary, from Modrinth</li></ul>',
		);
		expect(packTitle({ name: 'A Pack Named At Such Length', count: 4 })).toBe('A Pack Named At Such Length mod list');
		expect(packTitle({ name: 'A Pack Named At Such Length That It Will Not Fit In Any', count: 4 })).toBeUndefined();

		const empty = pages.get('pack/github/b/empty.html');

		expect(empty).toContain('<title>Empty - Minecraft modpack - ender index</title>');
		expect(empty).not.toContain('What mods are in');
	});

	test("list a pack's mod whose repository its author archived among the rest A to Z, as archived, with its source", () => {
		const page = sitePages({
			shell,
			site: SITE,
			mods: [mod, { repo: 'old/gone', host: 'github', archived: true, latest: { mods: [{ name: 'Gone Mod' }] } }],
			packs: [
				{
					repo: 'a/kept',
					host: 'github',
					name: 'Kept',
					count: 2,
					matched: ['github:fatlard1993/armor-hud', 'github:old/gone'],
					mods: [
						{ name: 'armor-hud', key: 'github:fatlard1993/armor-hud' },
						{ name: 'gone', key: 'github:old/gone' },
					],
				},
			],
		}).get('pack/github/a/kept.html');

		expect(page).toContain(
			'<ul><li><a href="./mod/github/fatlard1993/armor-hud">Armor HUD</a>, from its author\'s releases</li><li>Gone Mod, its repository archived by its author, <a href="https://github.com/old/gone">its source</a></li></ul>',
		);
	});

	test("keep the plain HTML out of sight wherever the page's script runs, which replaces it, and in sight where none does", async () => {
		const { PLAIN_PAGE } = await import('../client/pageData');
		const page = await Bun.file(new URL('../client/index.html', import.meta.url)).text();
		const [hidden, noscript] = page.split('<noscript>');

		expect(hidden).toMatch(new RegExp(`#${PLAIN_PAGE} \\{\\s*display: none;`));
		expect(noscript).toMatch(new RegExp(`#${PLAIN_PAGE} \\{\\s*display: block;`));
	});

	test("preview every shared link with a title, a description and a picture, the site's own where a page has none", () => {
		const tag = (file, property) =>
			pages.get(file).match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1];

		for (const file of [
			'index.html',
			'packs.html',
			'get.html',
			'authors.html',
			'findings.html',
			'pack/github/a/pack.html',
			'mod/github/fatlard1993/zoom.html',
		]) {
			expect(tag(file, 'og:title')).toBeTruthy();
			expect(tag(file, 'og:description')).toBeTruthy();
			expect(tag(file, 'og:image')).toBeTruthy();
		}

		expect(tag('packs.html', 'og:image')).toBe(`${SITE}ender.png`);
		expect(tag('pack/github/a/pack.html', 'og:description')).toStartWith(
			'A modpack of 5 mods for Minecraft 1.21.1 on NeoForge.',
		);
		expect(tag('mod/github/fatlard1993/zoom.html', 'og:description')).toBe(
			'Zoom &lt;Plus&gt;, a Minecraft mod by fatlard1993.',
		);
		expect(tag('mod/github/fatlard1993/armor-hud.html', 'og:image')).toBe(
			'https://raw.githubusercontent.com/fatlard1993/ender-index/data/icons/abc.png',
		);
	});

	test('say what each page is as schema.org data, closed only where it ends', () => {
		const schemaOf = file =>
			JSON.parse(pages.get(file).match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);

		expect(schemaOf('index.html')).toMatchObject({ '@type': 'WebSite', name: 'ender index', url: SITE });
		expect(schemaOf('mod/github/fatlard1993/armor-hud.html')).toMatchObject({
			'@type': 'SoftwareApplication',
			name: 'Armor HUD',
			applicationSubCategory: 'Minecraft mod',
			url: `${SITE}mod/github/fatlard1993/armor-hud`,
			sameAs: 'https://github.com/fatlard1993/armor-hud',
		});
		expect(schemaOf('pack/github/a/pack.html')).toMatchObject({
			name: 'A Pack </script>',
			applicationSubCategory: 'Minecraft modpack',
			operatingSystem: 'Minecraft 1.21.1',
			keywords: 'NeoForge',
		});
		expect(pages.get('mod/github/old/gone.html')).not.toContain('ld+json');
		expect(pages.get('404.html')).not.toContain('ld+json');
	});

	test("carry a mod's own words into its tags as written, dollar signs and all", () => {
		const words = "Costs $` and $' and $& to run, $$ in all.";
		const page = sitePages({
			shell,
			site: SITE,
			mods: [{ repo: 'dollar/mod', host: 'github', description: words, latest: { mods: [{ name: "Pay $'" }] } }],
			packs: [],
		}).get('mod/github/dollar/mod.html');
		const schema = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);

		expect(page).toContain(`<meta property="og:description" content="${words.replace('&', '&amp;')}" />`);
		expect(page).toContain(`<meta property="og:title" content="Pay $' - Minecraft mod" />`);
		expect(schema).toMatchObject({ name: "Pay $'", description: words });
		expect(page.match(/<\/head>/g)).toHaveLength(1);
	});

	test('name each page its own canonical address, the one the sitemap lists, and none for the page that stands in for the rest', () => {
		expect(pages.get('mod/github/fatlard1993/armor-hud.html')).toContain(
			`<link rel="canonical" href="${SITE}mod/github/fatlard1993/armor-hud" />`,
		);
		expect(pages.get('index.html')).toContain(`<link rel="canonical" href="${SITE}" />`);
		expect(pages.get('404.html')).not.toContain('rel="canonical"');

		const canonicalOf = html => html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
		const canonicals = [...pages].filter(([file]) => file.endsWith('.html')).map(([, html]) => canonicalOf(html));

		for (const listed of pages.get('sitemap.xml').match(/(?<=<loc>)[^<]+/g)) expect(canonicals).toContain(listed);
	});

	test("carry a mod's own data, so its page fetches no listing, and none for a mod the pages do not list", async () => {
		const { pageDataIn } = await import('../client/pageData');
		const data = pageDataIn(pages.get('mod/github/fatlard1993/armor-hud.html'), {
			host: 'github',
			repo: 'fatlard1993/armor-hud',
		});

		expect(data.entry.repo).toBe('fatlard1993/armor-hud');
		expect(Object.keys(data.relations)).toEqual(['needs', 'needed', 'works', 'clashes', 'alike']);
		expect(pages.get('mod/github/old/gone.html')).not.toContain('id="mod-page"');
	});

	test("say a mod's name, owner and what it is in plain HTML, linking its owner's other mods, for a crawler that runs no script", () => {
		const page = pages.get('mod/github/fatlard1993/armor-hud.html');

		expect(page).toContain('<main id="plain-page"><h1>Armor HUD</h1>');
		expect(page).toContain('<p>By <a href="./?author=fatlard1993">fatlard1993</a></p>');
		expect(page).toContain('<p>Your armor beside the hotbar, "shaking" when hit &amp; more.</p>');
		expect(page).toContain(
			'<h2>More from fatlard1993</h2><ul><li><a href="./mod/github/fatlard1993/zoom">Zoom &lt;Plus&gt;</a></li></ul>',
		);
		expect(pages.get('mod/github/old/gone.html')).not.toContain('plain-page');
		expect(pages.get('404.html')).not.toContain('plain-page');
	});

	test('name in sitemap.xml every page a search engine should list, and none only ender web fills', () => {
		const sitemap = pages.get('sitemap.xml');
		const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);

		expect(sitemap).toStartWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset');
		expect(listed).toContain(SITE);
		expect(listed).toContain(`${SITE}mod/github/fatlard1993/armor-hud`);
		expect(listed).toContain(`${SITE}pack/github/a/pack`);
		expect(listed).toContain(`${SITE}packs`);
		expect(listed.filter(url => /instances|mine|gone|404/.test(url))).toEqual([]);
	});

	test('date each mod and pack in the sitemap by its latest release, or its last push without one, and no place', () => {
		const made = (repo, extra) => ({
			repo,
			host: 'github',
			stars: 5,
			latest: { mods: [{ name: repo }], published: '2026-11-02T10:00:00Z', capabilities: [] },
			pushed: '2026-12-01T08:00:00Z',
			...extra,
		});
		const sitemap = sitePages({
			shell,
			site: SITE,
			mods: [
				made('a/released'),
				made('a/source', { fromSource: true, latest: { mods: [{ name: 'Source' }] } }),
				made('a/undated', { latest: { mods: [{ name: 'Undated' }], capabilities: [] }, pushed: 'not a date' }),
			],
			packs: [{ host: 'github', repo: 'me/family', name: 'Family', pushed: '2026-10-05T00:00:00Z' }],
		}).get('sitemap.xml');

		expect(sitemap).toContain(`<loc>${SITE}mod/github/a/released</loc><lastmod>2026-11-02</lastmod>`);
		expect(sitemap).toContain(`<loc>${SITE}mod/github/a/source</loc><lastmod>2026-12-01</lastmod>`);
		expect(sitemap).toContain(`<loc>${SITE}mod/github/a/undated</loc></url>`);
		expect(sitemap).toContain(`<loc>${SITE}pack/github/me/family</loc><lastmod>2026-10-05</lastmod>`);
		expect(sitemap).toContain(`<loc>${SITE}packs</loc></url>`);
	});

	test('split a sitemap past the most one may hold into sitemaps a sitemap.xml names', () => {
		const addresses = Array.from({ length: SITEMAP_MOST + 1 }, (_, at) => ({ url: `${SITE}mod/github/a/${at}` }));
		const files = sitemaps(SITE, addresses);

		expect([...files.keys()]).toEqual(['sitemap.xml', 'sitemap-1.xml', 'sitemap-2.xml']);
		expect(files.get('sitemap.xml')).toContain(`<sitemap><loc>${SITE}sitemap-2.xml</loc></sitemap>`);
		expect(files.get('sitemap-2.xml')).toContain(`<loc>${SITE}mod/github/a/${SITEMAP_MOST}</loc>`);
	});

	test('leave a route with no plain path, and every route listed since, to 404.html, the site as it is', () => {
		expect([...pages.keys()].filter(file => file.includes('odd') || file.includes('gist'))).toEqual([]);
		expect(pages.get('404.html')).toContain('<base href="/ender-index/" />');
		expect(pages.get('404.html')).toContain('<title>ender index</title>');
		expect(pages.has('packs.html')).toBe(true);
	});
});

describe('a page no search would ask for, left unlisted', () => {
	const shell = '<title>ender index</title>\n<base href="/" />\n</head>\n<body></body>';
	const bare = {
		repo: 'someone/bare',
		host: 'github',
		fromSource: true,
		targets: [{ loader: 'fabric', minecraft: '1.21.1' }],
	};
	const jar = { repo: 'someone/jar', host: 'github', latest: { mods: [{ name: 'Jar' }], capabilities: [] } };
	const listed = [
		bare,
		{ ...bare, repo: 'someone/described', description: 'Boats that float.' },
		jar,
		{ ...jar, repo: 'someone/fetched', downloads: 99 },
		{ ...jar, repo: 'someone/tutorial', stars: 40, latest: { mods: [{ name: 'Tutorial Mod' }], capabilities: [] } },
		{ ...jar, repo: 'someone/unfilled', stars: 3, latest: { mods: [{ name: '${name}' }], capabilities: [] } },
		{ ...bare, repo: 'someone/starred', stars: 1 },
		{ ...bare, repo: 'someone/declaring', suggests: ['github:someone/starred'], breaks: ['github:someone/packed'] },
		{ ...jar, repo: 'someone/downloaded', downloads: 100, latest: { mods: [{ name: 'Fetched' }], capabilities: [] } },
		{ ...bare, repo: 'someone/packed', packs: 2 },
		{ ...bare, repo: 'someone/needed' },
		{ ...bare, repo: 'someone/needing', needs: ['github:someone/needed'] },
		{ ...bare, repo: 'someone/crashing' },
		{ ...bare, repo: 'someone/played' },
		{ repo: 'old/gone', host: 'github', archived: true },
	];
	const crashes = {
		mods: { 'github:someone/crashing': { players: ['a', 'b', 'c'] } },
		pairs: {},
		tracking: { 'github:someone/crashing': { url: 'https://github.com/x/y/issues/1' } },
	};
	const suggestions = { shown: [{ mods: ['github:someone/played', 'github:someone/starred'], players: 3, hours: 9 }] };
	const pages = sitePages({ shell, site: SITE, mods: listed, packs: [], crashes, suggestions });
	const NOINDEX = '<meta name="robots" content="noindex, follow" />';
	const inSitemap = repo => pages.get('sitemap.xml').includes(`<loc>${SITE}mod/github/${repo}</loc>`);
	const printed = repo => `mod/github/${repo}` in JSON.parse(pages.get('indexnow.json'));

	test('is a mod no one has starred, downloaded, packed, depended on or reported, whatever it says of itself', () => {
		expect(searchedFor(bare, pageDataOf(bare, listed).relations)).toBe(false);
		expect(
			searchedFor({ ...bare, summary: { text: 'Boats', from: 'readme' } }, pageDataOf(bare, listed).relations),
		).toBe(false);
		expect(searchedFor({ ...bare, usedBy: 1 }, pageDataOf(bare, listed).relations)).toBe(true);
	});

	test('asks a search engine not to list it, and to follow its links, and is in no sitemap nor told to IndexNow', () => {
		for (const repo of [
			'someone/bare',
			'someone/described',
			'someone/jar',
			'someone/fetched',
			'someone/tutorial',
			'someone/unfilled',
			'someone/declaring',
		]) {
			expect(pages.get(`mod/github/${repo}.html`)).toContain(NOINDEX);
			expect(inSitemap(repo)).toBe(false);
			expect(printed(repo)).toBe(false);
		}
		expect(pages.get('mod/github/someone/described.html')).toContain('<main id="plain-page"><h1>');
	});

	test('is listed again once a rebuild finds a star, enough downloads, a pack or a mod using it, or what players report', () => {
		for (const repo of [
			'someone/starred',
			'someone/downloaded',
			'someone/packed',
			'someone/needed',
			'someone/crashing',
			'someone/played',
		]) {
			expect(pages.get(`mod/github/${repo}.html`)).not.toContain('name="robots"');
			expect(inSitemap(repo)).toBe(true);
			expect(printed(repo)).toBe(true);
		}
	});

	describe('a copy of a mod the index has with more stars', () => {
		const made = (repo, name, extra) => ({
			repo,
			host: 'github',
			targets: [{ loader: 'fabric', minecraft: '1.21.1' }],
			latest: { mods: [{ name }], capabilities: [] },
			...extra,
		});
		const copies = [
			made('first/voxy', 'Voxy', { stars: 1400 }),
			made('porter/voxy-neoforge', 'Voxy', { stars: 255 }),
			made('porter/voxy-forge', 'Voxy', { stars: 12 }),
			made('copier/voxy', 'voxy', { stars: 3 }),
			made('packed/voxy', 'Voxy', { stars: 2, packs: 1 }),
			made('forker/renamed', 'Renamed', { stars: 4, forkOf: { repo: 'first/voxy' } }),
		];
		const built = sitePages({ shell, site: SITE, mods: copies, packs: [] });
		const titled = repo => built.get(`mod/github/${repo}.html`).match(/<title>([^<]*)<\/title>/)[1];
		const listedHere = repo => !built.get(`mod/github/${repo}.html`).includes(NOINDEX);

		test('is titled with its owner, or its repository where its owner has two, and the first a search finds by the name alone', () => {
			expect(titled('first/voxy')).toBe('Is Voxy safe? Jar scan, Fabric, up to Minecraft 1.21.1 - ender index');
			expect(titled('porter/voxy-neoforge')).toBe(
				'Is Voxy (porter/voxy-neoforge) safe? Jar scan and versions - ender index',
			);
			expect(titled('porter/voxy-forge')).toBe('Is Voxy (porter/voxy-forge) safe? Jar scan and versions - ender index');
			expect(titled('copier/voxy')).toBe('Is voxy by copier safe? Jar scan, Fabric up to 1.21.1 - ender index');
			expect(titled('forker/renamed')).toBe('Is Renamed safe? Jar scan, Fabric, up to Minecraft 1.21.1 - ender index');
		});

		test('is listed only with a following of its own: ten stars, a pack installing it or a mod needing it', () => {
			expect(listedHere('first/voxy')).toBe(true);
			expect(listedHere('porter/voxy-neoforge')).toBe(true);
			expect(listedHere('packed/voxy')).toBe(true);
			expect(listedHere('copier/voxy')).toBe(false);
			expect(listedHere('forker/renamed')).toBe(false);
		});
	});

	test('is also each page the sitemap leaves out: a mod no longer listed, and what only ender web fills', () => {
		for (const file of ['mod/github/old/gone.html', 'instances.html', 'mine.html'])
			expect(pages.get(file)).toContain(NOINDEX);
		for (const file of ['index.html', 'packs.html', 'get.html', '404.html'])
			expect(pages.get(file)).not.toContain('name="robots"');
	});
});

describe("a scanned mod's page", () => {
	const shell =
		'<title>ender index</title>\n<base href="/" />\n<meta name="description" content="Minecraft mods." />\n</head>\n<body></body>';
	const lithium = {
		repo: 'CaffeineMC/lithium',
		host: 'github',
		description: 'A performance mod.',
		targets: [
			{ loader: 'fabric', minecraft: '~26.3' },
			{ loader: 'neoforge', minecraft: '[26.3, 26.4)' },
			{ loader: 'fabric', minecraft: '1.21.1' },
		],
		latest: { mods: [{ name: 'Lithium' }], capabilities: [] },
	};
	const sodium = {
		...lithium,
		repo: 'CaffeineMC/sodium',
		description: undefined,
		latest: { mods: [{ name: 'Sodium' }], capabilities: [] },
	};
	const voice = {
		repo: 'someone/voice',
		host: 'github',
		replaced: true,
		targets: [{ loader: 'fabric', minecraft: '1.21.1' }],
		latest: {
			mods: [{ name: 'Voice' }],
			capabilities: ['exec', 'network'],
			warnings: ['clipboard'],
			secrets: ['discord'],
			gained: ['exec'],
		},
	};
	const named = name => ({
		...voice,
		repo: `someone/${name.length}`,
		replaced: false,
		targets: [],
		latest: { mods: [{ name }], capabilities: [] },
	});
	const source = {
		...lithium,
		repo: 'someone/source',
		fromSource: true,
		latest: { mods: [{ name: 'Source' }], capabilities: [] },
	};
	const crashes = {
		mods: { 'github:CaffeineMC/lithium': { players: ['a', 'b', 'c'] } },
		pairs: {},
		tracking: { 'github:CaffeineMC/lithium': { url: 'https://github.com/fatlard1993/ender-index/issues/9' } },
	};
	const suggestions = {
		shown: [
			{
				mods: ['github:CaffeineMC/lithium', 'github:CaffeineMC/sodium'],
				tiles: [lithium, sodium],
				players: 3,
				hours: 9,
			},
		],
	};
	const pages = sitePages({
		shell,
		site: SITE,
		mods: [
			lithium,
			sodium,
			voice,
			source,
			named('Twenty Characters Ok'),
			named('Thirty Five Characters In A Name!!'),
			named('A Name So Long That Nothing But The Name Fits In It'),
		],
		packs: [],
		crashes,
		suggestions,
	});
	const titleOf = file => pages.get(file).match(/<title>([^<]*)<\/title>/)[1];
	const descriptionOf = file => pages.get(file).match(/<meta name="description" content="([^"]*)"/)[1];
	const plain = file => pages.get(file).match(/<main id="plain-page">(.*)<\/main>/s)[1];
	const headings = file => [...plain(file).matchAll(/<h2>([^<]*)<\/h2>/g)].map(([, heading]) => heading);

	test('is titled with the question it answers and what it runs on, shorter for a longer name, by name past what fits', () => {
		expect(titleOf('mod/github/CaffeineMC/lithium.html')).toBe(
			'Is Lithium safe? Jar scan, Fabric and NeoForge up to 26.3 - ender index',
		);
		expect(titleOf('mod/github/someone/20.html')).toBe('Is Twenty Characters Ok safe? Jar scan - ender index');
		expect(titleOf('mod/github/someone/34.html')).toBe(
			'Is Thirty Five Characters In A Name!! safe? Jar scan - ender index',
		);
		expect(titleOf('mod/github/someone/51.html')).toBe(
			'Is A Name So Long That Nothing But The Name Fits In It safe? - ender index',
		);
		expect(titleOf('mod/github/someone/source.html')).toBe('Source - Minecraft mod - ender index');
	});

	test('shows a chat its name and its own words, not the question a search asks', () => {
		const card = (file, property) =>
			pages.get(file).match(new RegExp(`<meta property="og:${property}" content="([^"]*)"`))[1];

		expect(card('mod/github/CaffeineMC/lithium.html', 'title')).toBe('Lithium - Minecraft mod');
		expect(card('mod/github/CaffeineMC/lithium.html', 'description')).toStartWith(
			'A performance mod. A Minecraft mod by CaffeineMC for Fabric and NeoForge, Minecraft ',
		);
		for (const file of pages.keys()) if (file.startsWith('mod/')) expect(card(file, 'title')).not.toContain('safe?');
	});

	test('keeps a chat card to what fits, a known-bad jar said first and versions left out where Modrinth has newer', () => {
		const long = { ...lithium, description: 'Many words '.repeat(60) };

		expect(cardDescription(long).length).toBeLessThanOrEqual(300);
		expect(cardDescription(long)).toEndWith('for Fabric and NeoForge, ' + versionSpan(lithium.targets) + '.');
		expect(cardDescription({ ...lithium, latest: { ...lithium.latest, knownBad: ['fractureiser'] } })).toStartWith(
			"Its latest jar is on the index's known-bad list: fractureiser. A performance mod.",
		);
		expect(cardDescription({ ...lithium, modrinth: { slug: 'lithium', minecraft: '99.1', loaders: ['fabric'] } })).toBe(
			'A performance mod. A Minecraft mod by CaffeineMC for Fabric and NeoForge.',
		);
	});

	test('says it has versions to show only where its jars name a loader', () => {
		const jar = { repo: 'a/b', latest: { mods: [{ name: 'Twenty Characters Ok' }], capabilities: [] } };

		expect(modHeadline({ ...jar, targets: [{ loader: 'fabric' }] })).toBe(
			'Is Twenty Characters Ok safe? Jar scan and versions',
		);
		expect(modHeadline({ ...jar, targets: [] })).toBe('Is Twenty Characters Ok safe? Jar scan');
		expect(
			modHeadline({
				...jar,
				latest: { mods: [{ name: 'A Name So Long That Not Even The Question Fits Around It' }], capabilities: [] },
			}),
		).toBeUndefined();
	});

	test('names the newest game version its jars run on, not the bound a range stops short of', () => {
		expect(newestVersion([{ minecraft: '[26.3, 26.4)' }, { minecraft: '1.21.1' }, {}])).toBe('26.3');
		expect(newestVersion([{ minecraft: '1.21.x' }, { minecraft: '>=1.20 <1.21' }])).toBe('1.21');
		expect(newestVersion([{ loader: 'fabric' }])).toBeUndefined();
	});

	test('is described by what its jar reaches, what it runs on, what players report and run it with, then its own words', () => {
		expect(descriptionOf('mod/github/CaffeineMC/lithium.html')).toBe(
			'Lithium by CaffeineMC, a Minecraft mod for Fabric and NeoForge, Minecraft 26.3+, 26.3.x and 1.21.1 on GitHub. A scan of its latest jar found none of what the index looks for, as talking to the internet or starting other programs. 3 ender players reported crashing with it. Ender players run it with...',
		);
		expect(modDescription({ ...lithium, targets: [] }, [])).toBe(
			'Lithium by CaffeineMC, a Minecraft mod. A scan of its latest jar found none of what the index looks for, as talking to the internet or starting other programs. A performance mod.',
		);
		expect(descriptionOf('mod/github/someone/voice.html')).toBe(
			'Voice by someone, a Minecraft mod for Fabric, Minecraft 1.21.1 on GitHub. A scan of its latest jar finds that it names Discord&#39;s login token, starts other programs, uses your clipboard and talks to the internet: findings, not verdicts.'.replaceAll(
				'&#39;',
				"'",
			),
		);
		expect(descriptionOf('mod/github/someone/source.html')).toBe('A performance mod.');
	});

	test('names the game versions its jars name, newest first, and none they do not', () => {
		const runsOn = minecraft => versionSpan(minecraft.map(range => ({ loader: 'fabric', minecraft: range })));

		expect(runsOn(['~1.19.3', '>=26.2 <=26.4'])).toBe('Minecraft 26.2 to 26.4 and 1.19.3+');
		expect(runsOn(['1.21.1', '1.21.1 || 26.1', '*'])).toBe('Minecraft 26.1 and 1.21.1');
		expect(runsOn(['1.18.2', '1.19.2', '1.20.1', '1.21.1', '26.1'])).toBe('Minecraft 26.1, 1.21.1, 1.20.1 and 2 older');
		expect(runsOn(['*'])).toBeUndefined();
		expect(runsOn([])).toBeUndefined();
	});

	test('heads in plain HTML what is searched for, where the page has something to say under it', () => {
		expect(headings('mod/github/CaffeineMC/lithium.html')).toEqual([
			'Is Lithium safe?',
			'Lithium crashes',
			'Lithium versions and loaders',
			'What ender players run with Lithium',
			'More from CaffeineMC',
		]);
		expect(headings('mod/github/someone/source.html')).toEqual(['Source versions and loaders', 'More from someone']);
		expect(headings('mod/github/someone/20.html').filter(heading => /versions/.test(heading))).toEqual([]);

		const page = plain('mod/github/CaffeineMC/lithium.html');

		expect(page).toContain('A finding is not a verdict');
		expect(page).toContain('found none of what the index looks for');
		expect(page).toContain('<a href="./findings">What findings mean</a>');
		expect(page).toContain(
			'<li>Lithium for Fabric: Minecraft 26.3+, 1.21.1</li><li>Lithium for NeoForge: Minecraft 26.3.x</li>',
		);
		expect(page).toContain(
			'<p>What its releases on GitHub name. A build its author publishes only elsewhere, as on Modrinth, is not counted here.</p>',
		);
		expect(page).toContain(
			'3 ender players reported crashing with it. <a href="https://github.com/fatlard1993/ender-index/issues/9">The reports</a>',
		);
		expect(page).toContain(
			'<li><a href="./mod/github/CaffeineMC/sodium">Sodium</a>, 3 players, up to 9 hours together</li>',
		);
	});

	test('lays out every finding of its latest jar, what each usually means, and what changed', () => {
		const page = plain('mod/github/someone/voice.html');

		expect(page).toContain("Its code names where Discord's login token is kept.");
		expect(page).toContain('<li>It starts other programs: usually to open a folder or a link; few mods need it.</li>');
		expect(page).toContain('<li>It talks to the internet: usually update checks, skins, voice chat or telemetry.</li>');
		expect(page).toContain('New in its latest release: starts other programs.');
		expect(page).toContain('A jar in one of its releases was changed after publishing.');
		expect(page.indexOf('starts other programs:')).toBeLessThan(page.indexOf('talks to the internet:'));
	});

	test('lists the game versions for each loader once each, the newest first', () => {
		const targets = ['1.20.1', '1.21 || 1.21.1', '~26.3', '1.21'].map(minecraft => ({ loader: 'fabric', minecraft }));

		expect(plainModPage({ ...source, targets }, [], {})).toContain(
			'<li>Source for Fabric: Minecraft 26.3+, 1.21.1, 1.21, 1.20.1</li>',
		);
	});

	test('names the mods like it after it, and heads nothing it has none of', () => {
		const tile = { host: 'github', repo: 'a/b', latest: { mods: [{ name: 'Starlight' }] } };
		const relations = { alike: { tiles: [tile] }, works: { tiles: [] } };

		expect(plainModPage(source, [source], relations)).toContain(
			'<h2>Mods like Source</h2><ul><li><a href="./mod/github/a/b">Starlight</a></li></ul>',
		);
		expect(plainModPage(source, [source], relations)).not.toContain('Works with');
	});
});

test("builds every page's route from the one map the router reads, a pack's and a mod's too", async () => {
	const { modPath, packRoute } = await import('../client/search');

	expect(routeTo('pack', { host: 'github', owner: 'me', name: 'family' })).toBe('/pack/github/me/family');
	expect(routeTo('authorsPart', { part: 'funding' })).toBe('/authors/funding');
	expect(packRoute({ repo: 'me/family' })).toBe(routeTo('pack', { host: 'github', owner: 'me', name: 'family' }));
	expect(modPath({ host: 'gitlab', repo: 'group/sub/project' })).toBe('/mod/gitlab/group%2Fsub/project');
	expect(Object.values(ROUTES).every(route => route.startsWith('/'))).toBe(true);
});

describe('the readme badge', () => {
	test('links a readme to the public page of the mod it is copied for, whichever host the mod is on', async () => {
		const { SITE: PUBLIC, badgeMarkdown } = await import('../client/badge');
		const { modPath } = await import('../client/search');

		expect(PUBLIC).toBe(SITE);
		expect(badgeMarkdown(modPath({ host: 'github', repo: 'you/your-mod' }))).toBe(
			`[![Get it on ender index](${SITE}badge.svg)](${SITE}mod/github/you/your-mod)`,
		);
		expect(badgeMarkdown(modPath({ host: 'gitlab', repo: 'group/sub/mod' }))).toEndWith(
			`(${SITE}${modPath({ host: 'gitlab', repo: 'group/sub/mod' }).slice(1)})`,
		);
	});

	test('is the one the authors guide shows, and the site the build is published at', async () => {
		const { badgeMarkdown } = await import('../client/badge');
		const { modPath } = await import('../client/search');
		const guide = await Bun.file(new URL('../client/authors.md', import.meta.url)).text();
		const workflow = await Bun.file(new URL('../.github/workflows/site.yml', import.meta.url)).text();

		expect(guide).toContain(badgeMarkdown(modPath({ host: 'github', repo: 'you/your-mod' })));
		expect(workflow).toContain(`--pages ${SITE}`);
	});

	test("is one image carrying the site's icon and its words, written beside the pages with the preview picture", async () => {
		const { badgeSvg } = await import('../client/badge');
		const { writeSiteFiles } = await import('../scripts/buildSite');
		const svg = badgeSvg();

		expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" width="178" height="44"');
		expect(svg.trim()).toEndWith('</svg>');
		expect(svg.match(/<svg/g)).toHaveLength(1);
		expect(svg).toContain('fill="#6ef0dc"');
		expect(svg).toContain('>GET IT ON</text>');
		expect(svg).toContain('>ender index</text>');
		expect(svg).toContain('aria-label="Get it on ender index"');

		const out = `${process.env.TMPDIR ?? '/tmp'}/badge-${process.pid}`;

		await writeSiteFiles(out);
		expect(await Bun.file(`${out}/badge.svg`).text()).toBe(svg);
		expect((await Bun.file(`${out}/ender.png`).bytes()).slice(1, 4)).toEqual(new TextEncoder().encode('PNG'));
	});
});
