import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

import { browser } from './dom';

const mod = (id, name, extra) => ({ loader: 'fabric', id, name, minecraft: '~26.3', environment: '*', ...extra });

const entry = (repo, mods, extra) => ({
	repo,
	host: 'github',
	stars: 1,
	description: '',
	targets: mods.map(({ loader, minecraft }) => ({ loader, minecraft })),
	latest: { tag: '1.0', published: '2026-10-01T00:00:00Z', mods, provides: [], capabilities: [] },
	...extra,
});

const listing = [
	entry('CaffeineMC/lithium', [mod('lithium', 'Lithium')], {
		stars: 2192,
		description: 'Performance',
		funding: [{ platform: 'ko_fi', url: 'https://ko-fi.com/lithium' }],
	}),
	entry('copy/client', [mod('sodium', 'Sodium')], {
		stars: 0,
		latest: { tag: 'v5', mods: [mod('sodium', 'Sodium')], provides: [], capabilities: ['network'] },
	}),
	entry('a/backpacks', [mod('backpacks', 'Backpacks', { environment: 'client' })], {
		stars: 60,
		environment: 'client',
	}),
];

const settle = async (until, tries = 50) => {
	for (let tried = 0; tried < tries && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};

let restore;
let SearchPage;

beforeAll(async () => {
	restore = browser({
		responses: {
			'/search.json': listing,
			'version_manifest_v2.json': { versions: [{ id: '26.3', type: 'release' }] },
			'/mods/CaffeineMC/lithium.json': {
				repo: 'CaffeineMC/lithium',
				license: 'LGPL-3.0',
				created: '2019-07-01T00:00:00Z',
				pushed: '2026-10-20T00:00:00Z',
				readme: 'README.md',
				releases: [
					{
						tag: '1.0',
						assets: [
							{
								name: 'lithium.jar',
								mods: [{ id: 'lithium', depends: ['fabricloader', 'sodium'] }],
								scan: { capabilities: { network: { 'me/Check.class': ['java/net/http/HttpClient.send'] } } },
							},
						],
					},
				],
			},
			'/mods/copy/client.json': {
				repo: 'copy/client',
				releases: [
					{
						tag: 'v5',
						assets: [
							{
								name: 'client.jar',
								url: 'https://example.invalid/client.jar',
								mods: [mod('sodium', 'Sodium')],
								scan: {
									version: 1,
									capabilities: {
										exec: {
											'META-INF/jars/sqlite-jdbc.jar!org/sqlite/util/OSInfo.class': ['java/lang/ProcessBuilder.start'],
											'x/shadow/org/h2/tools/Server.class': ['java/lang/Runtime.exec'],
										},
									},
									signals: {
										webhook: { 'x/Send.class': ['https://discord.com/api/webhooks/1'] },
										beacon: { 'x/Ping.class': ['a call a newer scanner names'] },
									},
									secrets: { discord: { 'x/Grab.class': ['\\discord\\Local Storage\\leveldb'] } },
									hosts: { '10.0.0.7': ['x/Send.class'] },
									unreadable: [],
								},
							},
							{ name: 'broken.jar', url: 'https://example.invalid/broken.jar', error: 'not a zip' },
							{
								name: 'extra.jar',
								url: 'https://example.invalid/extra.jar',
								mods: [mod('sodium', 'Sodium')],
								unsourced: { count: 1, classes: ['x/Send.class'] },
								knownBad: 'a payload reported and confirmed',
								scan: { version: 3, capabilities: {}, hosts: {}, unreadable: [] },
							},
						],
					},
					{
						tag: 'v4',
						assets: [
							{
								name: 'client-4.jar',
								mods: [mod('sodium', 'Sodium')],
								scan: { capabilities: {}, hosts: {}, unreadable: [] },
							},
						],
					},
				],
			},
			'/explanations.json': {
				'github:copy/client': {
					exec: {
						text: 'It asks the system which platform it is on.',
						by: 'copy',
						release: 'v4',
						covers: { calls: ['java/lang/ProcessBuilder.start'], hosts: [] },
						issue: 'https://github.com/fatlard1993/ender-index/issues/10',
					},
				},
				'github:CaffeineMC/lithium': {
					network: {
						text: 'It asks Modrinth whether a newer version is out.',
						by: 'jellysquid3',
						release: '1.0',
						issue: 'https://github.com/fatlard1993/ender-index/issues/9',
					},
				},
			},
			'/pack-pages/me/family.json': {
				host: 'github',
				repo: 'me/family',
				name: 'Family',
				count: 1,
				matched: [],
				formats: ['ender'],
				install: 'ender import gh:me/family',
				mods: [{ name: 'Sodium', jar: 'modrinth', modrinth: 'sodium' }],
			},
			'CaffeineMC/lithium/HEAD/README.md': '![shields](https://img.shields.io/x) A mod.\n\n![The farm](docs/farm.png)',
		},
	});
	(await import('../client/data')).forgetLoaded();
	({ default: SearchPage } = await import('../client/SearchPage'));
});

afterAll(() => restore());

const mount = async search => {
	history.replaceState(null, '', `/ender-index/${search}`);
	document.body.innerHTML = '';

	const page = new SearchPage({ appendTo: document.body });

	await settle(
		() =>
			document.querySelectorAll('.card, [class*="Card"]').length > 0 ||
			document.body.textContent.includes('No mods match'),
	);

	return page;
};

describe('the search page', () => {
	test('lists everything, the most relied on first, before anything is typed', async () => {
		const page = await mount('');
		const text = document.body.textContent;

		expect(text).toContain('3 of 3 indexed repositories, most relied on first');
		expect(text.indexOf('Lithium')).toBeLessThan(text.indexOf('Backpacks'));
		page.destroy();
	});

	test('opens a card in place to show its pictures, dates and needs, and closes it again', async () => {
		const page = await mount('');
		const card = [...document.querySelectorAll('[class*="Card"]')].find(found => found.textContent.includes('Lithium'));

		card.querySelector('p').click();
		await settle(() => card.textContent.includes('Everything about Lithium'));

		expect([...card.querySelectorAll('img')].map(img => img.getAttribute('src'))).toContain(
			'https://raw.githubusercontent.com/CaffeineMC/lithium/HEAD/docs/farm.png',
		);
		expect(card.textContent).toContain('LGPL-3.0');
		expect(card.textContent).toContain('Needs');
		expect(card.textContent).toContain('sodium');

		const toggle = [...card.querySelectorAll('button')].find(button => button.textContent.includes('Hide details'));

		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		toggle.click();
		await settle(() => toggle.textContent.includes('Show details'));
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		page.destroy();
	});

	test('says when the mod a search names is claimed by nothing established', async () => {
		const page = await mount('?q=sodium');

		const caution = [...document.querySelectorAll('.finding')].find(chip => chip.textContent.startsWith('few stars'));

		expect(caution.querySelector('.tooltip').textContent).toContain(
			'no repository with 50 stars or more declares "Sodium"',
		);
		expect(document.body.textContent).toContain('ender add gh:copy/client');
		page.destroy();
	});

	test('narrows by what the address asks for, and writes back what is chosen', async () => {
		const page = await mount('?side=client');

		expect(document.body.textContent).toContain('1 of 3 indexed repositories');
		expect(document.body.textContent).toContain('Backpacks');
		expect(location.search).toBe('?side=client');
		page.destroy();
	});

	test('shows each filter chip and Collect as pressed or not, from what they toggle', async () => {
		const page = await mount('?support=1&avoid=network');
		const button = label =>
			[...document.querySelectorAll('button')].find(found => found.textContent.trim().startsWith(label));

		expect(button('Takes support').getAttribute('aria-pressed')).toBe('true');
		expect(button('talks to the internet').getAttribute('aria-pressed')).toBe('true');
		expect(button('starts other programs').getAttribute('aria-pressed')).toBe('false');

		button('Takes support').click();
		expect(button('Takes support').getAttribute('aria-pressed')).toBe('false');
		expect(button('Takes support').classList.contains('selected')).toBe(false);
		page.destroy();

		const { collectButton } = await import('../client/controls');
		const { collection } = await import('../client/collection');
		const lithium = listing[0];

		expect(collectButton(lithium).elem.getAttribute('aria-pressed')).toBe('false');
		collection.toggle(lithium, 'Lithium');
		expect(collectButton(lithium).elem.getAttribute('aria-pressed')).toBe('true');
		expect(collectButton(lithium).elem.className).not.toContain('intent-success');
		collection.clear();
	});

	test('gives a support link its heart through the icon option, not an Icon appended inside it', async () => {
		const page = await mount('');
		const support = [...document.querySelectorAll('a')].find(
			link => link.getAttribute('href') === 'https://ko-fi.com/lithium',
		);

		expect(support.textContent).toStartWith('Support');
		expect(support.className).toContain('fa-heart');
		expect([...support.children].some(child => child.classList.contains('fa-heart'))).toBe(false);
		page.destroy();
	});
});

test("names the phone's filters button by what pressing it does, with how many filters are on", async () => {
	const page = await mount('?side=client');
	const fold = [...document.querySelectorAll('button')].find(button => button.textContent.includes('filters'));

	expect(fold.textContent.trim()).toBe('Show filters (1)');
	fold.click();
	expect(fold.textContent.trim()).toBe('Hide filters (1)');
	page.destroy();
});

test("shows a mod's install command as Code, with Code's own copy button", async () => {
	const page = await mount('');
	const command = [...document.querySelectorAll('code')].find(code =>
		code.textContent.startsWith('ender add gh:CaffeineMC/lithium'),
	);

	expect(command.tagName).toBe('CODE');
	expect(command.classList.contains('language-shell')).toBe(true);
	expect([...command.children].some(child => child.className.includes('fa-copy'))).toBe(true);
	page.destroy();
});

test("heads the search, the index's home, with the index's name and no breadcrumb", async () => {
	const page = await mount('');

	expect(document.querySelector('[role="heading"][aria-level="1"]').textContent).toBe('ender index');
	expect(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).toHaveLength(0);
	page.destroy();
});

describe('pages that send the visitor somewhere', () => {
	test("offer Get ender's downloads as links to the files, not buttons that set the location", async () => {
		document.body.innerHTML = '';

		const { default: GetPage } = await import('../client/GetPage');
		const page = new GetPage({ appendTo: document.body });
		const downloads = [...document.querySelectorAll('a')].filter(link =>
			link.getAttribute('href')?.startsWith('https://github.com/fatlard1993/ender-launcher/releases/latest/download/'),
		);

		expect(downloads.map(link => link.getAttribute('href').split('/').at(-1))).toEqual([
			'Ender-mac-arm64.dmg',
			'Ender-mac-x64.dmg',
			'Ender-Setup.exe',
		]);
		expect(downloads.every(link => link.className.includes('variant-button'))).toBe(true);
		page.destroy();
	});

	test('lead from a pack the index does not list to every pack by a link', async () => {
		document.body.innerHTML = '';

		const { default: PackPage } = await import('../client/PackPage');
		const page = new PackPage({ appendTo: document.body, host: 'github', owner: 'no', name: 'pack' });

		await settle(() => document.body.textContent.includes('is not a pack the index lists'));

		const every = [...document.querySelectorAll('a')].find(link => link.textContent.trim().startsWith('Every pack'));

		expect(every.getAttribute('href')).toBe('./packs');
		page.destroy();
	});
});

describe("a mod's page", () => {
	test('tells of classes the source does not have, and keeps unread jars in view whatever the filters', async () => {
		document.body.innerHTML = '';
		history.replaceState(null, '', '/ender-index/mod/github/copy/client?mc=1.2.5');

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'copy', name: 'client' });

		await settle(() => document.body.textContent.includes('Jars the crawl could not read'));

		expect(document.body.textContent).toContain('No jar matches');
		expect(document.body.textContent).toContain('broken.jar, in v5, could not be read or scanned');
		page.destroy();
		history.replaceState(null, '', '/ender-index/');

		document.body.innerHTML = '';

		const again = new ModPage({ appendTo: document.body, host: 'github', owner: 'copy', name: 'client' });

		await settle(() => document.body.textContent.includes('warns of unsourced'));

		expect(document.body.textContent).toContain('x/Send.class: no source for it in the repository at this release');
		expect(document.body.textContent).toContain(
			"This jar is on the index's known-bad list: a payload reported and confirmed. ender will not install it.",
		);
		again.destroy();
	});

	test('says outright when a jar names where other programs keep logins, and lays out every other finding', async () => {
		document.body.innerHTML = '';

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'copy', name: 'client' });

		await settle(() => document.body.textContent.includes("Discord's login token"));

		const text = document.body.textContent;
		const exec = [...document.querySelectorAll('details')].find(details =>
			details.querySelector('summary')?.textContent.includes('Starts other programs'),
		);

		expect(text).toContain("Its code names where Discord's login token is kept. No mod has a reason to");
		expect(text).toContain('Posts into a chat: normal for a server relaying chat to Discord');
		expect(exec.querySelector('summary').textContent).toStartWith(
			'Unusual Starts other programs: usually to open a folder or a link',
		);
		expect(text).toContain('Unusual: starts other programs · Worth a look: posts into a chat');
		expect(exec.textContent).toContain('only in what look like libraries it bundles');
		expect(exec.textContent).toContain('In sqlite-jdbc.jar, a library it bundles:');
		expect(exec.textContent).toContain('In what looks like org.h2, a library it bundles:');
		expect(exec.textContent).toContain(
			'Written for v4, it does not cover what this jar has since: java/lang/Runtime.exec',
		);
		expect(text).toContain('its author explains starts other programs; not posts into a chat, beacon');
		expect(text).toContain('Worth a look: posts into a chat, beacon');
		expect(text).toContain('Worth a look Beacon');
		expect(text).toContain('10.0.0.7 (an address, not a name)');
		expect(text).toContain(
			"New since v4: starts other programs, posts into a chat, beacon, names Discord's login token",
		);
		expect(text).toContain('broken.jar, in v5, could not be read or scanned');
		expect(text).toContain('Read by scanner version 1');
		expect(document.querySelector('a[href*="template=rescan.yml"]')?.textContent).toBe('Ask for a rescan');
		page.destroy();
	});

	test('opens a picture of the gallery large when it is pressed, rather than following its link', async () => {
		document.body.innerHTML = '';

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });
		const picture = () =>
			[...document.querySelectorAll('a')].find(
				link => link.getAttribute('href') === 'https://raw.githubusercontent.com/CaffeineMC/lithium/HEAD/docs/farm.png',
			);

		await settle(() => picture() !== undefined);

		const pressed = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });

		picture().dispatchEvent(pressed);

		expect(pressed.defaultPrevented).toBe(true);
		expect(document.querySelector('dialog')?.textContent).toContain('Open the file');
		document.querySelector('dialog')?.remove();
		page.destroy();
	});
	test("is headed in its bar by the mod's name, after a breadcrumb of links, and repeats no h1 below", async () => {
		document.body.innerHTML = '';

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });
		const heading = () => document.querySelector('[role="heading"][aria-level="1"]');

		await settle(() => heading()?.textContent === 'Lithium');

		const crumbs = [...document.querySelectorAll('nav[aria-label="Breadcrumb"] a')].map(link => link.textContent);

		expect(crumbs).toEqual(['ender index']);
		expect(document.querySelector('nav[aria-label="Breadcrumb"] [aria-current]')).toBeNull();
		expect(document.querySelector('h1')).toBeNull();
		page.destroy();
	});

	test("is titled as the build titles it, so a search engine running the page's script keeps the build's title", async () => {
		const { sitePages } = await import('../scripts/buildSite');
		const built = sitePages({
			shell: '<title>ender index</title>\n</head>\n<body></body>',
			site: 'https://x.example/ender-index/',
			mods: listing,
			packs: [{ host: 'github', repo: 'me/family', name: 'Family', count: 1, mods: [] }],
		});
		const titleIn = file => built.get(file).match(/<title>([^<]*)<\/title>/)[1];
		const { default: ModPage } = await import('../client/ModPage');
		const { default: PackPage } = await import('../client/PackPage');

		document.body.innerHTML = '';
		document.title = '';

		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });

		await settle(() => document.title !== '');
		expect(titleIn('mod/github/CaffeineMC/lithium.html')).toBe(
			'Lithium - Minecraft mod for Fabric, up to 26.3 - ender index',
		);
		expect(document.title).toBe(titleIn('mod/github/CaffeineMC/lithium.html'));
		page.destroy();

		document.body.innerHTML = '';
		document.title = '';

		const pack = new PackPage({ appendTo: document.body, host: 'github', owner: 'me', name: 'family' });

		await settle(() => document.title !== '');
		expect(titleIn('pack/github/me/family.html')).toBe('Family mod list: every mod in it, A to Z - ender index');
		expect(document.title).toBe(titleIn('pack/github/me/family.html'));
		pack.destroy();
	});

	test("answers on its first screen what the build's plain HTML answers, so a search engine running its script still reads it", async () => {
		const { sitePages } = await import('../scripts/buildSite');
		const built = sitePages({
			shell: '<title>ender index</title>\n</head>\n<body></body>',
			site: 'https://x.example/ender-index/',
			mods: listing,
			packs: [],
		});
		const asked = ['Is Lithium safe?', 'Lithium versions and loaders'];
		const { default: ModPage } = await import('../client/ModPage');

		for (const heading of asked)
			expect(built.get('mod/github/CaffeineMC/lithium.html')).toContain(`<h2>${heading}</h2>`);

		document.body.innerHTML = '';

		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });
		const headings = () => [...document.querySelectorAll('h2')].map(heading => heading.textContent);

		await settle(() => headings().includes(asked[0]));

		expect(headings()).toEqual(expect.arrayContaining(asked));
		expect(document.body.textContent).toContain('Lithium for Fabric: Minecraft');
		page.destroy();
	});

	test('offers Open in ender beside its install command, an ender:// link, with Get ender for a visitor without it', async () => {
		document.body.innerHTML = '';

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });
		const opener = () =>
			[...document.querySelectorAll('a')].find(link => link.textContent.trim().startsWith('Open in ender'));

		await settle(() => opener()?.style.display === '');

		expect(opener().getAttribute('href')).toBe('ender://mod/github/CaffeineMC/lithium');
		expect(opener().className).toContain('variant-button');
		expect(document.body.textContent).toContain('ender add gh:CaffeineMC/lithium');
		expect(document.body.textContent).toContain('if nothing happens, ender is not installed yet');
		expect([...document.querySelectorAll('a')].some(link => link.textContent.trim() === 'Get ender')).toBe(true);
		page.destroy();
	});

	test("shows its author's explanation beside the finding it answers, as theirs and unchecked", async () => {
		document.body.innerHTML = '';

		const { default: ModPage } = await import('../client/ModPage');
		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'CaffeineMC', name: 'lithium' });
		const finding = () =>
			[...document.querySelectorAll('details')].find(details =>
				details.querySelector('summary')?.textContent.includes('Talks to the internet'),
			);

		await settle(() => finding()?.textContent.includes('It asks Modrinth'));

		expect(finding().textContent).toContain('From its author, jellysquid3, written for 1.0');
		expect(finding().textContent).toContain('Their own words, which the index has not checked.');
		expect(finding().querySelector('a[href$="findings/network"]')?.textContent).toBe('What reaching network means');
		expect(document.body.textContent).toContain('its author explains talks to the internet');
		expect(
			[...document.querySelectorAll('a')].some(link => link.textContent.startsWith('Explain a finding, as its author')),
		).toBe(true);
		page.destroy();
	});
});

test("titles each of the site's places as the build titles it, so a search engine running its script keeps the title", async () => {
	const { sitePages } = await import('../scripts/buildSite');
	const built = sitePages({
		shell: '<title>ender index</title>\n</head>\n<body></body>',
		site: 'https://x.example/ender-index/',
		mods: listing,
		packs: [],
	});
	const titleIn = file => built.get(file).match(/<title>([^<]*)<\/title>/)[1];

	for (const [file, place] of [
		['packs.html', 'PacksPage'],
		['get.html', 'GetPage'],
		['authors.html', 'AuthorsPage'],
		['findings.html', 'FindingsPage'],
	]) {
		const { default: Page } = await import(`../client/${place}`);

		document.body.innerHTML = '';
		document.title = '';

		const page = new Page({ appendTo: document.body });

		await settle(() => document.title !== '');
		expect(document.title).toBe(titleIn(file));
		page.destroy();
	}
});

describe("a mod's Docs tab", () => {
	// happy-dom's parser drops a document's first heading and its links' addresses under DOMPurify, where a browser's
	// and jsdom's keep them
	beforeAll(async () => {
		const { default: purify } = await import('dompurify');
		const { JSDOM } = await import('jsdom');
		const { window: parser } = new JSDOM('');

		mock.module('dompurify', () => ({ default: root => purify(root === globalThis.window ? parser : root) }));
	});

	const TREE = 'https://api.github.com/repos/CaffeineMC/lithium/git/trees/HEAD?recursive=1';
	const RAW = 'https://raw.githubusercontent.com/CaffeineMC/lithium/HEAD/';
	const serving = answers => {
		const real = globalThis.fetch;
		const asked = [];

		globalThis.fetch = async (request, options) => {
			const address = String(request?.url ?? request);

			asked.push(address);

			return address in answers ? answers[address]() : real(request, options);
		};

		return { asked, restore: () => (globalThis.fetch = real) };
	};
	const RECORD = '/mods/CaffeineMC/lithium.json';
	const docsTab = () => document.querySelector('[data-tab="docs"]');
	const docsPanel = () => document.getElementById(docsTab().getAttribute('aria-controls'));
	const contents = () => [...docsPanel().querySelectorAll('nav a')].map(link => link.textContent);
	const article = () => docsPanel().querySelector('article')?.textContent ?? '';
	const shown = words =>
		[...document.querySelectorAll('p, a')].some(
			found => found.textContent === words && !found.closest('[style*="display: none"]'),
		);
	const linkTo = words => [...docsPanel().querySelectorAll('a')].find(link => link.textContent === words);
	const open = async (address = '/ender-index/mod/github/CaffeineMC/lithium') => {
		const { default: ModPage } = await import('../client/ModPage');
		const { default: SiteRouter } = await import('../client/SiteRouter');
		const { ROUTES } = await import('../client/route');

		document.head.innerHTML = '<base href="/ender-index/">';
		document.body.innerHTML = '';
		sessionStorage.clear();
		history.replaceState(null, '', address);

		const router = new SiteRouter({
			appendTo: document.body,
			mode: 'history',
			routeLinks: false,
			views: { [ROUTES.mod]: ModPage },
		});

		await settle(() => docsTab() && document.body.textContent.includes('A mod.'));

		return {
			follow: words =>
				import('../client/route').then(({ navigate, routeOf }) => {
					const url = new URL(linkTo(words).getAttribute('href'), document.baseURI);

					navigate(routeOf(url), { hash: url.hash });
				}),
			destroy: () => {
				router.destroy();
				document.head.innerHTML = '';
			},
		};
	};
	const files = {
		[`${RAW}docs/guide/setup.md`]: () =>
			new Response(
				'# Setting up\n\nPress the [button](../faq.md#why).\n\n## First\n\n## Then\n\n[Backpacks](https://github.com/A/backpacks/blob/main/docs/use.md#how) [None](https://github.com/x/unlisted)',
			),
		[`${RAW}docs/faq.md`]: () => new Response('# FAQ\n\nWhy not.'),
	};
	const tree = (...paths) => Response.json({ truncated: false, tree: paths.map(path => ({ path, type: 'blob' })) });
	const listedByHost = () =>
		tree('README.md', 'LICENSE.md', '.github/FUNDING.md', 'docs/guide/setup.md', 'docs/faq.md', 'CHANGELOG.md');

	test('lists the documents only once it is opened, with how many, and opens the first at an address of its own', async () => {
		const network = serving({ [TREE]: listedByHost, ...files });

		try {
			const page = await open();

			expect(network.asked).not.toContain(TREE);
			expect(docsTab().textContent).toBe('Docs');

			docsTab().click();
			await settle(() => article().includes('Why not.'));

			expect(location.pathname).toBe('/ender-index/mod/github/CaffeineMC/lithium/docs/faq');
			expect(document.title).toBe('FAQ - Lithium docs - ender index');
			// One line names the mod while a document is read, in place of all that introduces it
			expect(shown('Performance')).toBe(false);
			expect(shown('Lithium')).toBe(true);
			expect(docsTab().textContent).toBe('Docs3');
			expect(contents()).toEqual(['FAQ', 'Setup', 'Changelog']);

			await page.follow('Setup');
			await settle(() => article().includes('Press the button'));

			expect(location.pathname).toBe('/ender-index/mod/github/CaffeineMC/lithium/docs/guide/setup');
			expect(contents()).toEqual(['FAQ', 'Setting up', 'First', 'Then', 'Changelog']);
			expect(docsPanel().querySelector('nav [aria-current]').textContent).toBe('Setting up');
			expect(linkTo('docs/guide/setup.md on GitHub').getAttribute('href')).toEndWith('/blob/HEAD/docs/guide/setup.md');
			expect(network.asked.filter(address => address === TREE)).toHaveLength(1);

			document.querySelector('[data-tab="readme"]').click();
			expect(location.pathname).toBe('/ender-index/mod/github/CaffeineMC/lithium');
			expect(document.title).toStartWith('Lithium - Minecraft mod');

			page.destroy();
		} finally {
			network.restore();
		}
	});

	test("shows a document at the address it was sent by, whatever the listing says, and leads its links to the index's pages", async () => {
		const network = serving({ [TREE]: () => new Response('', { status: 403 }), ...files });

		try {
			const page = await open('/ender-index/mod/github/CaffeineMC/lithium/docs/guide/setup');

			await settle(() => article().includes('Press the button') && linkTo('Backpacks').target === '');

			expect(docsTab().getAttribute('aria-selected')).toBe('true');
			expect(linkTo('button').getAttribute('href')).toBe('./mod/github/CaffeineMC/lithium/docs/faq#why');
			expect(linkTo('Backpacks').getAttribute('href')).toBe('./mod/github/a/backpacks/docs/use#how');
			expect(linkTo('None').getAttribute('href')).toBe('https://github.com/x/unlisted');
			expect(linkTo('None').target).toBe('_blank');

			page.destroy();
		} finally {
			network.restore();
		}
	});

	test('takes the documents the crawl kept over asking their host, and has no tab for a mod with none', async () => {
		let docs = [
			{ path: 'docs/guide/setup.md', title: 'Setting up' },
			{ path: 'docs/faq.md', title: 'Questions' },
		];
		const record = {
			repo: 'CaffeineMC/lithium',
			readme: 'README.md',
			releases: [],
		};
		const real = await import('../client/search');
		const network = serving({
			[`${real.INDEX}${RECORD}`]: () => Response.json({ ...record, docs }),
			[TREE]: listedByHost,
			...files,
		});

		try {
			let page = await open();

			expect(docsTab().textContent).toBe('Docs2');
			docsTab().click();
			await settle(() => article() !== '');
			expect(contents()).toEqual(['Setting up', 'First', 'Then', 'Questions']);
			page.destroy();

			docs = [];
			document.body.innerHTML = '';
			page = open();
			await settle(() => document.body.textContent.includes('A mod.'));
			expect(docsTab()).toBeNull();
			(await page).destroy();
			expect(network.asked).not.toContain(TREE);
		} finally {
			network.restore();
		}
	});

	test('says when GitHub cut its listing short or would not give it, or has no such file, with the repository to read them in', async () => {
		let answer = () => Response.json({ truncated: true, tree: [{ path: 'docs/usage.md', type: 'blob' }] });
		const network = serving({ [TREE]: () => answer() });

		try {
			let page = await open();

			docsTab().click();
			await settle(() => docsPanel().textContent.includes('did not load'));

			expect(contents()[0]).toBe('Usage');
			expect(docsPanel().textContent).toContain('GitHub did not give the file at docs/usage.md.');
			expect(docsPanel().textContent).toContain(
				'The repository has more files than GitHub lists in one answer, so documents past them are missing here.',
			);
			expect(linkTo('CaffeineMC/lithium on GitHub').getAttribute('href')).toBe('https://github.com/CaffeineMC/lithium');
			page.destroy();

			answer = () => new Response('', { status: 403 });
			page = await open();
			docsTab().click();
			await settle(() => docsPanel().textContent.includes('asks to wait'));

			expect(docsPanel().textContent).toContain('GitHub asks to wait before listing the documents');
			expect(docsPanel().textContent).toContain('60 times an hour');
			expect(docsPanel().textContent).not.toContain('No documents');
			expect(linkTo('CaffeineMC/lithium on GitHub')).toBeDefined();
			page.destroy();
		} finally {
			network.restore();
		}
	});
});

describe('the search page before its index arrives', () => {
	test('keeps its loading state when the collection changes meanwhile', async () => {
		const { collection } = await import('../client/collection');

		history.replaceState(null, '', '/ender-index/');
		document.body.innerHTML = '';

		const page = new SearchPage({ appendTo: document.body });

		collection.toggle(listing[0], 'Lithium');

		expect(document.body.textContent).toContain('Loading the index');
		expect(document.body.textContent).not.toContain('No mods match');

		collection.clear();
		page.destroy();
	});
});

describe('the collection bar', () => {
	test('scrolls as a Content, empties the collection at once, and Undo brings every mod back', async () => {
		document.body.innerHTML = '';

		const { default: CollectionBar } = await import('../client/CollectionBar');
		const { collection } = await import('../client/collection');

		collection.clear();
		collection.toggle(listing[0], 'Lithium');
		collection.toggle(listing[2], 'Backpacks');

		const bar = new CollectionBar({ appendTo: document.body });

		expect(bar.elem.className).toContain('Content');
		expect(bar.elem.classList.contains('column')).toBe(true);

		[...bar.elem.querySelectorAll('button')].find(button => button.className.includes('fa-trash')).click();
		expect(collection.items).toEqual([]);

		const undo = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Undo');

		expect(undo.closest('.notify, [class*="Notify"]').textContent).toContain('Emptied the collection of 2 mods');
		undo.click();
		expect(collection.items.map(item => item.repo)).toEqual(['CaffeineMC/lithium', 'a/backpacks']);
		collection.clear();
		bar.destroy();
	});
});

describe("a pack's page", () => {
	test('opens on its mods with no readme to open on, and says in an EmptyState that none matches what was typed', async () => {
		document.body.innerHTML = '';

		const { default: PackPage } = await import('../client/PackPage');
		const page = new PackPage({ appendTo: document.body, host: 'github', owner: 'me', name: 'family' });

		await settle(() => !document.querySelector('[data-tab="mods"]') && document.querySelector('.readme input'));

		const states = () => [...document.querySelectorAll('[class*="EmptyState"]')].map(state => state.textContent);

		expect(document.querySelector('[data-tab="overview"]').textContent).toBe('Mods1');
		expect(document.querySelector('.readme').textContent).toContain('Sodium');

		const filter = document.querySelector('input[aria-label="Filter its mods"]');

		filter.value = 'zzz';
		filter.dispatchEvent(new Event('input', { bubbles: true }));

		expect(states().some(text => text.includes('None of its mods match') && text.includes('"zzz"'))).toBe(true);
		page.destroy();
	});
});

test("a pack's page offers Open in ender as an ender:// link beside its import command and Get ender", async () => {
	document.body.innerHTML = '';

	const { default: PackPage } = await import('../client/PackPage');
	const page = new PackPage({ appendTo: document.body, host: 'github', owner: 'me', name: 'family' });
	const opener = () =>
		[...document.querySelectorAll('a')].find(link => link.textContent.trim().startsWith('Open in ender'));

	await settle(() => opener()?.style.display === '');

	expect(opener().getAttribute('href')).toBe('ender://pack/github/me/family');
	expect(document.body.textContent).toContain('ender import gh:me/family');
	expect([...document.querySelectorAll('a')].some(link => link.textContent.trim() === 'Get ender')).toBe(true);
	page.destroy();
});

test('offers no Open in ender on a Mac, whose Ender.app cannot take the link yet, nor the words about it', async () => {
	const { openInEnderButtons, openInEnderNote } = await import('../client/ui');
	const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15';
	const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0';
	const linux = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0';

	expect(openInEnderButtons('mod', { repo: 'a/b' }, mac)).toEqual([]);
	expect(openInEnderNote('Install', mac)).toBe('');
	expect(openInEnderButtons('mod', { repo: 'a/b' }, windows)).toHaveLength(1);
	expect(openInEnderButtons('pack', { repo: 'a/b' }, linux)[0].elem.getAttribute('href')).toBe(
		'ender://pack/github/a/b',
	);
	expect(openInEnderNote('Install', linux)).toContain('if nothing happens, ender is not installed yet');
});

test("an ender:// link names a mod or a pack by its host and whole repository, a GitLab group's included", async () => {
	const { enderLink } = await import('../client/ui');

	expect(enderLink('mod', { repo: 'a/b' })).toBe('ender://mod/github/a/b');
	expect(enderLink('mod', { host: 'gitlab', repo: 'group/sub/name' })).toBe('ender://mod/gitlab/group/sub/name');
	expect(enderLink('pack', { host: 'modrinth', repo: 'someone/pack' })).toBe('ender://pack/modrinth/someone/pack');
});

test("closes a page with the index's license and whose work it shows", async () => {
	const { siteFooter } = await import('../client/ui');
	const footer = siteFooter();

	expect(footer.elem.textContent).toContain("The index's code and records are under the MIT license");
	expect(footer.elem.textContent).toContain(
		"A mod's name, description, icon, readme and documents belong to its author",
	);
	expect(footer.elem.querySelector('a[href$="/blob/main/LICENSE"]')?.textContent).toBe('MIT license');
	expect(footer.elem.querySelector('a[href="https://fatlard1993.github.io/"]')?.textContent).toBe(
		'more from fatlard1993',
	);
});

describe('a pack page', () => {
	test('a mod the index has not got is a card of what Modrinth says of it, or its name alone when Modrinth said nothing', async () => {
		const { entryCard } = await import('../client/PackPage');
		const mod = {
			name: 'Config Manager',
			file: 'cm.jar',
			source: 'https://github.com/a/cm',
			jar: 'modrinth',
			modrinth: 'configmanager',
		};
		const card = entryCard(mod, {
			project: { title: 'Config Manager', description: 'Keeps your configs', icon: 'https://cdn.example/cm.png' },
		}).elem;
		const links = [...card.querySelectorAll('a')].map(link => [link.textContent, link.getAttribute('href')]);

		expect(card.textContent).toContain('Keeps your configs');
		expect(card.querySelector('img').getAttribute('src')).toBe('https://cdn.example/cm.png');
		expect(links).toEqual([
			['Read more on Modrinth', 'https://modrinth.com/project/configmanager'],
			['Its source', 'https://github.com/a/cm'],
		]);
		expect(entryCard({ name: 'Lone', jar: 'none' }).elem.textContent).toContain('Lone');
	});

	test("marks a pack's mods from Modrinth or CurseForge with a chip of each, and warns only of those nothing can fetch", async () => {
		const { packWarnings, sourceChips } = await import('../client/packs');
		const said = pack =>
			packWarnings(pack)
				.map(warning => warning.elem.textContent)
				.join('\n');
		const chips = pack =>
			sourceChips(pack).map(chip => [chip.elem.textContent, chip.elem.className, chip.options.tooltip]);

		expect(chips({ fromModrinth: 2, fromCurseforge: 3, missing: 1 })).toEqual([
			[
				expect.stringMatching(/^2 from Modrinth/),
				expect.stringContaining('modrinth'),
				expect.stringContaining('put on Modrinth'),
			],
			[
				expect.stringMatching(/^3 from CurseForge/),
				expect.stringContaining('curseforge'),
				expect.stringContaining('put on CurseForge'),
			],
		]);
		expect(chips({ missing: 1 })).toEqual([]);
		expect(said({ fromModrinth: 2, fromCurseforge: 3 })).toBe('');
		expect(said({ missing: 1 })).toContain('1 of its mods have no jar the index can find');
		expect(said({ missing: 1 })).not.toContain('key');
	});

	test("a CurseForge mod's card says its jar comes from CurseForge", async () => {
		const { entryCard } = await import('../client/PackPage');

		expect(entryCard({ name: 'JEI', jar: 'curseforge', curseforge: '238222' }).elem.textContent).toContain(
			'jar from CurseForge',
		);
		expect(
			entryCard({ name: 'Look', kind: 'resourcepacks', jar: 'curseforge', curseforge: '9' }).elem.textContent,
		).toContain('resource pack · from CurseForge');
	});

	test('a CurseForge mod shows the picture and summary CurseForge gave the crawl', async () => {
		const { entryCard } = await import('../client/PackPage');
		const card = entryCard({
			name: 'Just Enough Items',
			jar: 'none',
			curseforge: '238222',
			summary: 'View items and recipes',
			icon: 'https://media.forgecdn.net/jei.png',
		}).elem;

		expect(card.querySelector('img').getAttribute('src')).toBe('https://media.forgecdn.net/jei.png');
		expect(card.textContent).toContain('View items and recipes');
		expect(card.textContent).toContain('Read more on CurseForge');
	});

	test('a CurseForge mod links its page there, by its number or, for a resource or shader pack, by its kind', async () => {
		const { entryCard } = await import('../client/PackPage');
		const hrefOf = mod => entryCard(mod).elem.querySelector('a')?.getAttribute('href');

		expect(entryCard({ name: 'JEI', jar: 'none', curseforge: '238222' }).elem.querySelector('a').textContent).toBe(
			'Read more on CurseForge',
		);
		expect(hrefOf({ name: 'JEI', jar: 'none', curseforge: '238222' })).toBe(
			'https://www.curseforge.com/projects/238222',
		);
		expect(hrefOf({ name: 'Stay True', kind: 'resourcepacks', jar: 'none', curseforge: 'stay-true' })).toBe(
			'https://www.curseforge.com/minecraft/texture-packs/stay-true',
		);
		expect(hrefOf({ name: 'BSL', kind: 'shaderpacks', jar: 'none', curseforge: 'bsl-shaders' })).toBe(
			'https://www.curseforge.com/minecraft/shaders/bsl-shaders',
		);
	});

	test('says who made a pack, what it asks for, and the servers it adds', async () => {
		const { packByline, packServers } = await import('../client/PackPage');
		const pack = {
			version: '3',
			author: 'Ada',
			loader: 'fabric',
			loaderVersion: '0.20.1',
			memory: 6144,
			mods: [],
			servers: [{ name: 'Ours', address: 'play.example.com' }],
		};
		const holder = document.createElement('div');

		for (const part of [...packByline(pack), ...packServers(pack)]) holder.append(part.elem);

		for (const said of [
			'version 3',
			'by Ada',
			'Fabric 0.20.1',
			'asks for 6 GB of memory',
			'Servers (1)',
			'play.example.com',
		])
			expect(holder.textContent).toContain(said);

		expect(holder.textContent).not.toContain('pinned');
		expect(packServers({ mods: [] })).toEqual([]);
	});

	test('lists its mods as one A to Z list of tiles, filtered by tabs of where each comes from, its resource and shader packs in a tab of their own', async () => {
		const { modsPanel } = await import('../client/PackPage');
		const pack = {
			count: 4,
			mods: [
				{ name: 'gh:b/named', key: 'github:b/named' },
				{ name: 'gh:b/named again', key: 'github:b/named' },
				{ name: 'Zeta', jar: 'modrinth', modrinth: 'zeta' },
				{ name: 'alpha', jar: 'curseforge', curseforge: '7', optional: true, description: 'Zoom with C' },
			],
			extras: [
				{
					kind: 'shaderpacks',
					name: 'Complementary',
					jar: 'modrinth',
					modrinth: 'complementary',
					optional: true,
					default: true,
				},
			],
		};
		const byKey = new Map([
			['github:b/named', { host: 'github', repo: 'b/named', latest: { mods: [{ id: 'middle', name: 'Middle' }] } }],
		]);
		const panel = modsPanel(pack, byKey).elem;

		document.body.replaceChildren(panel);

		const tab = id => panel.querySelector(`[data-tab="${id}"]`);
		const titles = () => [...panel.querySelectorAll('[aria-label="Its mods"] h3')].map(title => title.textContent);

		expect([...panel.querySelectorAll('[data-tab]')].map(button => [button.dataset.tab, button.textContent])).toEqual([
			['all', 'All3'],
			['indexed', 'In the index1'],
			['modrinth', 'Modrinth1'],
			['curseforge', 'CurseForge1'],
			['optional', 'Optional1'],
			['extras', 'Resource and shader packs1'],
		]);
		expect(titles()).toEqual(['alpha', 'Middle', 'Zeta']);
		expect(panel.textContent).toContain('Every mod the pack installs, A to Z.');
		expect(panel.textContent).toContain('optional, off by default');

		tab('modrinth').click();
		expect(titles()).toEqual(['Zeta']);
		expect(panel.textContent).toContain('the jar is the one their author put on Modrinth');

		tab('optional').click();
		expect(titles()).toEqual(['alpha']);

		tab('extras').click();
		expect(titles()).toEqual(['Complementary']);
		expect(panel.textContent).toContain('shader pack · optional, on by default · from Modrinth');

		tab('optional').click();

		const filter = panel.querySelector('input[aria-label="Filter its mods"]');

		filter.value = 'zoom';
		filter.dispatchEvent(new Event('input', { bubbles: true }));
		expect(titles()).toEqual(['alpha']);
	});

	test("takes a readme's opening paragraph of words, not of badges, as the pack's summary", async () => {
		const { openingOf } = await import('../client/PackPage');
		const prose = document.createElement('div');

		prose.innerHTML =
			'<p><a href="x">Discord badge</a> <a href="y">CurseForge downloads badge here</a></p><p>Short.</p><p>A GregTech pack about the long road from the stone age to space.</p><p>Later words.</p>';
		expect(openingOf(prose)).toBe('A GregTech pack about the long road from the stone age to space.');
		prose.innerHTML = '<p>Short.</p>';
		expect(openingOf(prose)).toBeUndefined();
	});
});

describe("a mod's page on GitHub Pages", () => {
	test("asks for an author's other mods again after a failed answer, and takes a missing file as none", async () => {
		const { authorTiles } = await import('../client/ModPage');
		const real = globalThis.fetch;
		const answers = [new Response('', { status: 503 }), Response.json([{ repo: 'flaky/one' }])];
		let asked = 0;

		globalThis.fetch = async () => {
			asked += 1;

			return answers.shift() ?? new Response('', { status: 404 });
		};

		try {
			expect(await authorTiles('github:flaky')).toEqual([]);
			expect(await authorTiles('github:flaky')).toEqual([{ repo: 'flaky/one' }]);
			expect(await authorTiles('github:flaky')).toEqual([{ repo: 'flaky/one' }]);
			expect(asked).toBe(2);
			expect(await authorTiles('github:lonely')).toEqual([]);
			expect(await authorTiles('github:lonely')).toEqual([]);
			expect(asked).toBe(3);
		} finally {
			globalThis.fetch = real;
		}
	});

	// A mod listed since the listing the page read: only its own data can show it
	const fresh = entry('new/mod', [mod('newmod', 'New Mod')], {
		description: 'Brand new',
		stars: 3,
		needs: ['github:CaffeineMC/lithium'],
	});
	const record = { repo: 'new/mod', releases: [] };
	const serving = (pages = {}) => {
		const real = globalThis.fetch;
		const asked = [];

		globalThis.fetch = async (request, options) => {
			const address = String(request?.url ?? request);

			asked.push(address);

			if (address.endsWith('/mods/new/mod.json')) return Response.json(record);

			const page = Object.entries(pages).find(([ending]) => address.endsWith(ending));

			return page ? new Response(page[1]) : real(request, options);
		};

		return { asked, restore: () => (globalThis.fetch = real) };
	};
	const open = async () => {
		const { default: ModPage } = await import('../client/ModPage');

		document.body.innerHTML = '';

		const page = new ModPage({ appendTo: document.body, host: 'github', owner: 'new', name: 'mod' });

		await settle(() => /Brand new|is not in the index/.test(document.body.textContent));

		const text = document.body.textContent;

		page.destroy();

		return text;
	};

	test('shows a mod from the data its page carries, with no listing to find it in', async () => {
		const { pageDataOf, pageDataScript } = await import('../client/pageData');
		const network = serving();

		document.head.insertAdjacentHTML('beforeend', pageDataScript(pageDataOf(fresh, [...listing, fresh])));

		try {
			const text = await open();

			expect(text).toContain('Brand new');
			expect(text).toContain('What it needs');
			expect(text).not.toContain('is not in the index');
		} finally {
			network.restore();
			document.getElementById('mod-page').remove();
		}
	});

	test("opened from another page, reads the mod's data from its own page, and the listing where it has none", async () => {
		const { pageDataOf, pageDataScript } = await import('../client/pageData');
		const html = `<html><head>${pageDataScript(pageDataOf(fresh, [...listing, fresh]))}</head><body></body></html>`;
		let network = serving({ '/mod/github/new/mod': html });

		try {
			expect(await open()).toContain('Brand new');
			expect(network.asked.some(address => address.endsWith('/mod/github/new/mod'))).toBe(true);
		} finally {
			network.restore();
		}

		// ender web and a local build serve no such page: the listing, as before, which has not got it
		network = serving();

		try {
			expect(await open()).toContain('new/mod is not in the index');
		} finally {
			network.restore();
		}
	});
});

describe("a mod's Related tab", () => {
	test('has a tab for each relation it has, with how many, and one for what it needs that the index has not got', async () => {
		const { relatedTabsOf } = await import('../client/pageData');
		const none = { count: 0, tiles: [] };
		const relations = {
			needs: none,
			needed: { count: 99, tiles: [] },
			works: none,
			clashes: { count: 3, tiles: [] },
			alike: none,
		};

		expect(relatedTabsOf(relations)).toEqual([
			{ id: 'needed', label: 'What needs it', count: 99 },
			{ id: 'clashes', label: 'Does not work with', count: 3 },
		]);
		expect(relatedTabsOf({ ...relations, needed: none, clashes: none }, true)).toEqual([
			{ id: 'needs', label: 'What it needs', count: 0 },
		]);
		expect(relatedTabsOf({ ...relations, needed: none, clashes: none })).toEqual([]);
	});
});

describe('a way to support someone', () => {
	test('is one style everywhere: a link away, named for its site, with what it is for in a tooltip', async () => {
		const { supportButton } = await import('../client/ui');
		const plain = supportButton({ url: 'https://ko-fi.com/ada', label: 'Ko-fi' });
		const named = supportButton({
			url: 'https://patreon.com/ada',
			label: 'Patreon',
			text: 'Support',
			tooltip: 'Support the author on Patreon',
		});

		expect(plain.elem.getAttribute('href')).toBe('https://ko-fi.com/ada');
		expect(plain.elem.getAttribute('target')).toBe('_blank');
		expect(plain.elem.getAttribute('rel')).toBe('noopener noreferrer');
		expect(plain.elem.textContent).toStartWith('Ko-fi');
		expect(plain.elem.textContent).toContain('Support them on Ko-fi');
		expect(named.elem.textContent).toStartWith('Support');
		expect(named.elem.textContent).toContain('Support the author on Patreon');
	});

	test('is drawn by every page through supportButton, not a link of its own', async () => {
		const sources = await Promise.all(
			['ModPage', 'SearchPage', 'madeBy', 'InstancesPage', 'PackPage'].map(name =>
				Bun.file(`client/${name}.js`).text(),
			),
		);

		for (const source of sources) expect(source).not.toMatch(/\{ url, label \}\) =>\s*new Link\(/);
	});
});
