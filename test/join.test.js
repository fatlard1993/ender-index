import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

const ID = 'aa5e1f0c9b2d4e6f8a1b3c5d7e9f0a2b';

const entry = (repo, id, extra) => ({
	repo,
	host: 'github',
	stars: 2000,
	summary: { text: `What ${id} does`, from: 'jar' },
	targets: [{ loader: 'fabric', minecraft: '1.21.1' }],
	latest: {
		tag: '1.0',
		mods: [{ loader: 'fabric', id, name: id, minecraft: '1.21.1' }],
		provides: [],
		capabilities: [],
	},
	...extra,
});

const listing = [entry('CaffeineMC/lithium', 'lithium'), entry('CaffeineMC/sodium', 'sodium')];

const family = {
	format: 1,
	name: 'Family',
	version: '3',
	author: 'Ada',
	summary: 'What we play on Fridays',
	minecraft: '1.21.1',
	loader: 'fabric',
	mods: [
		'sodium',
		'gh:CaffeineMC/lithium',
		{ spec: 'mr:zoomify', optional: true, description: 'Zoom with C', default: true },
		'cf:jei',
	],
	resourcepacks: ['mr:faithful-32x'],
};

const gistOf = (files, extra) => ({ id: ID, files, ...extra });

const answering =
	(responses = {}) =>
	async url => {
		const found = Object.entries(responses).find(([ending]) => String(url).endsWith(ending));

		if (found === undefined) return new Response('', { status: 404 });
		if (found[1] instanceof Response) return found[1];

		return typeof found[1] === 'string' ? new Response(found[1]) : Response.json(found[1]);
	};

const settle = async (until, tries = 100) => {
	for (let tried = 0; tried < tries && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};

let restore;

beforeAll(() => {
	restore = browser({
		responses: {
			'/search.json': listing,
			[`/gists/${ID}`]: gistOf({ 'ender.pack.json': { filename: 'ender.pack.json', content: JSON.stringify(family) } }),
		},
	});
});

afterAll(async () => {
	restore();
	(await import('../client/data')).forgetLoaded();
});

describe('the pack an invite names', () => {
	test("is read from the address's pack, as ender reads a gist or a GitHub repository", async () => {
		const { invitedSpec } = await import('../client/invite');

		expect(invitedSpec(`?pack=gist:${ID}`)).toBe(`gist:${ID}`);
		expect(invitedSpec(`?pack=${encodeURIComponent(`https://gist.github.com/ada/${ID}`)}`)).toBe(`gist:${ID}`);
		expect(invitedSpec('?pack=gh:family/pack')).toBe('gh:family/pack');
		expect(invitedSpec('?pack=https://github.com/family/pack')).toBe('gh:family/pack');
	});

	test('is nothing else: no script, no path, no other site', async () => {
		const { invitedSpec } = await import('../client/invite');

		for (const search of [
			'',
			'?pack=',
			'?pack=javascript:alert(1)',
			`?pack=${encodeURIComponent('javascript:alert(document.cookie)//gist:')}${ID}`,
			'?pack=gh:../x',
			'?pack=gh:a/..',
			'?pack=gh:a/b/c',
			'?pack=%2Fetc%2Fpasswd',
			'?pack=https://github.com/a/b/../../c',
			'?pack=https://evil.example/a/b',
			'?pack=data:text/html,x',
			'?gist=' + ID,
		]) {
			expect(invitedSpec(search)).toBeUndefined();
		}
	});
});

describe('reading an invited pack', () => {
	test("lists a gist's ender pack, each mod by the index's entry for it where the index has one", async () => {
		const { readInvite } = await import('../client/invite');
		const pack = await readInvite(`gist:${ID}`, {
			listing,
			ask: answering({
				[`/gists/${ID}`]: gistOf({
					'ender.pack.json': { filename: 'ender.pack.json', content: JSON.stringify(family) },
				}),
			}),
		});

		expect(pack).toMatchObject({ name: 'Family', minecraft: '1.21.1', loader: 'fabric', version: '3', author: 'Ada' });
		expect(pack.mods.map(row => row.indexed?.repo ?? row.modrinth ?? row.curseforge)).toEqual([
			'CaffeineMC/sodium',
			'CaffeineMC/lithium',
			'zoomify',
			'jei',
		]);
		expect(pack.mods[2]).toMatchObject({ optional: true, description: 'Zoom with C', default: true });
		expect(pack.extras).toEqual([{ name: 'faithful-32x', modrinth: 'faithful-32x', kind: 'resourcepacks' }]);
	});

	test("reads a gist's file whole from GitHub's own link when its API cuts it short, and from no other", async () => {
		const { readInvite } = await import('../client/invite');
		const cut = raw_url =>
			answering({
				[`/gists/${ID}`]: gistOf({
					'ender.pack.json': { filename: 'ender.pack.json', truncated: true, content: '{', raw_url },
				}),
				'/raw/ender.pack.json': JSON.stringify(family),
			});

		expect(
			(await readInvite(`gist:${ID}`, { ask: cut(`https://gist.githubusercontent.com/ada/${ID}/raw/ender.pack.json`) }))
				.name,
		).toBe('Family');
		await expect(readInvite(`gist:${ID}`, { ask: cut('https://evil.example/raw/ender.pack.json') })).rejects.toThrow(
			'GitHub gave no link to the whole of',
		);
	});

	test("lists a repository's ender pack from its default branch", async () => {
		const { readInvite } = await import('../client/invite');
		const pack = await readInvite('gh:ada/family', {
			listing,
			ask: answering({ '/ada/family/HEAD/ender.pack.json': JSON.stringify(family) }),
		});

		expect(pack.name).toBe('Family');
		expect(pack.mods[1].indexed.repo).toBe('CaffeineMC/lithium');
	});

	test("lists a repository's CurseForge manifest, and a pack the index lists in another form from the index", async () => {
		const { readInvite } = await import('../client/invite');
		const manifest = {
			manifestType: 'minecraftModpack',
			name: 'Forged',
			minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.2.0', primary: true }] },
			files: [{ projectID: 238222, fileID: 1, required: true }],
		};

		expect(
			await readInvite('gh:ada/forged', { ask: answering({ '/ada/forged/HEAD/manifest.json': manifest }) }),
		).toMatchObject({
			name: 'Forged',
			minecraft: '1.20.1',
			loader: 'forge',
			loaderVersion: '47.2.0',
			mods: [{ curseforge: '238222' }],
		});

		const page = {
			name: 'Wizardry',
			minecraft: '1.21.1',
			loader: 'fabric',
			mods: [
				{ name: 'Lithium', key: 'github:CaffeineMC/lithium' },
				{ name: 'Zoomify', jar: 'modrinth', modrinth: 'zoomify' },
			],
		};
		const pack = await readInvite('gh:ada/wizardry', {
			listing,
			ask: answering({}),
			listed: async repo => (repo === 'ada/wizardry' ? page : undefined),
		});

		expect(pack.name).toBe('Wizardry');
		expect(pack.mods.map(row => row.indexed?.repo ?? row.modrinth)).toEqual(['CaffeineMC/lithium', 'zoomify']);
	});

	test('says plainly why it cannot list a pack: a gist gone, a gist of no pack, a repository it cannot read, a busy GitHub', async () => {
		const { Unread, readInvite } = await import('../client/invite');
		const why = async (spec, responses) => {
			try {
				await readInvite(spec, { ask: answering(responses) });
			} catch (error) {
				expect(error).toBeInstanceOf(Unread);

				return error.message;
			}

			throw new Error('it read');
		};

		expect(await why(`gist:${ID}`, {})).toContain(`There is no gist ${ID} to read: it was deleted`);
		expect(
			await why(`gist:${ID}`, { [`/gists/${ID}`]: gistOf({ 'notes.md': { filename: 'notes.md', content: 'hi' } }) }),
		).toContain('holds no ender.pack.json');
		expect(
			await why(`gist:${ID}`, {
				[`/gists/${ID}`]: gistOf({ 'ender.pack.json': { filename: 'ender.pack.json', content: '{"mods":[]}' } }),
			}),
		).toContain('ender import would refuse it too');
		expect(await why('gh:ada/private', {})).toContain('It may be private, which ender cannot read either');
		expect(await why(`gist:${ID}`, { [`/gists/${ID}`]: new Response('', { status: 403 }) })).toContain(
			'only so many times an hour',
		);
	});
});

describe('the invite page', () => {
	const mount = async search => {
		const { default: JoinPage } = await import('../client/JoinPage');

		history.replaceState(null, '', `/ender-index/join${search}`);
		document.body.innerHTML = '';
		document.title = '';

		return new JoinPage({ appendTo: document.body });
	};

	test('shows the pack from its gist, what ender is, its download, and the one command', async () => {
		const page = await mount(`?pack=gist:${ID}`);

		await settle(() => document.querySelector('h1')?.textContent === 'Family');

		const text = document.body.textContent;
		const links = [...document.querySelectorAll('a')];
		const lithium = links.find(link => link.textContent === 'lithium');

		expect(document.querySelector('h1').textContent).toBe('Family');
		expect(text).toContain('Minecraft 1.21.1 with Fabric');
		expect(text).toContain('by Ada');
		expect(text).toContain('ender is a free program that installs Minecraft');
		expect(text).toContain(`ender import gist:${ID}`);
		expect(text).toContain('Its mods (4)');
		expect(lithium.getAttribute('href')).toBe('./mod/github/CaffeineMC/lithium');
		expect(lithium.closest('[role="listitem"]').textContent).toContain('by CaffeineMC');
		expect(links.find(link => link.textContent === 'zoomify').getAttribute('href')).toBe(
			'https://modrinth.com/project/zoomify',
		);
		expect(text).toContain(
			'curl -fsSL https://raw.githubusercontent.com/fatlard1993/ender-launcher/main/install.sh | sh',
		);
		expect(links.find(link => link.textContent === 'Get ender' && link.getAttribute('href') === './get')).toBeDefined();
		page.destroy();
	});

	test('offers no Open in ender until ender opens a pack it reads from a gist the index does not list', async () => {
		const page = await mount(`?pack=gist:${ID}`);

		await settle(() => document.querySelector('h1')?.textContent === 'Family');

		const links = [...document.querySelectorAll('a')];

		expect(links.some(link => link.textContent.includes('Open in ender'))).toBe(false);
		expect(links.some(link => link.getAttribute('href')?.startsWith('ender:'))).toBe(false);
		page.destroy();
	});

	test('names no pack, and runs nothing, for an address that is not a gist or a repository', async () => {
		const page = await mount(`?pack=${encodeURIComponent('javascript:alert(1)')}`);

		expect(document.body.textContent).toContain('This invite names no pack');
		expect(document.body.textContent).not.toContain('ender import');
		expect([...document.querySelectorAll('a')].some(link => /^javascript:/i.test(link.getAttribute('href')))).toBe(
			false,
		);
		page.destroy();
	});

	test('says why it cannot list a private repository, and still gives the command', async () => {
		const page = await mount('?pack=gh:ada/private');

		await settle(() => document.body.textContent.includes('cannot be listed here'));
		expect(document.body.textContent).toContain('It may be private, which ender cannot read either');
		expect(document.body.textContent).toContain('ender import gh:ada/private');
		page.destroy();
	});

	test('is titled as the build titles it, the same for every pack', async () => {
		const { sitePages } = await import('../scripts/buildSite');
		const built = sitePages({
			shell: '<title>ender index</title>\n<meta name="description" content="" />\n</head>\n<body></body>',
			site: 'https://x.example/ender-index/',
			mods: listing,
			packs: [],
		}).get('join.html');
		const page = await mount(`?pack=gist:${ID}`);

		expect(built).toContain('<title>An invite to play a Minecraft modpack - ender index</title>');
		expect(document.title).toBe('An invite to play a Minecraft modpack - ender index');
		expect(built).toContain('<meta name="robots" content="noindex, follow" />');
		expect(built).toContain('<meta property="og:image" content="https://x.example/ender-index/ender.png" />');
		expect(built).toMatch(/<meta name="description" content="Someone sent you a Minecraft modpack[^"]*ender/);
		expect(built).toContain('<a href="./get">');
		page.destroy();
	});
});
