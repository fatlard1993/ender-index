import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

import { browser } from './dom';

const RAW = 'https://raw.githubusercontent.com/';
const jar = { name: 'boats-1.0.jar', url: 'https://x.example/boats-1.0.jar' };
const runs = [{ loader: 'fabric', id: 'x', name: 'X', minecraft: '~26.3', environment: '*' }];
const mod = (repo, extra) => ({
	repo,
	host: 'github',
	stars: 1,
	description: 'Said of it',
	latest: { tag: '1.0', published: '2026-10-01T00:00:00Z', mods: [{ ...runs[0], name: repo }], capabilities: [] },
	targets: [{ loader: 'fabric', minecraft: '~26.3' }],
	...extra,
});
const released = [{ tag: '1.0', published: '2026-10-01T00:00:00Z', assets: [{ ...jar, mods: runs }] }];
const long = 'A ship is built of blocks and sailed from its helm. '.repeat(10);

let restore;
let ModPage;
let page;

beforeAll(async () => {
	restore = browser({
		responses: {
			'/search.json': [
				mod('me/boats'),
				mod('me/bare', { license: 'NOASSERTION' }),
				mod('me/unbuilt', { fromSource: true }),
			],
			'version_manifest_v2.json': { versions: [] },
			'/mods/me/boats.json': {
				repo: 'me/boats',
				readme: 'README.md',
				pictures: ['media/kept.png'],
				releases: released,
			},
			'/mods/me/bare.json': { repo: 'me/bare', license: 'NOASSERTION', readme: null, releases: released },
			'/mods/me/unbuilt.json': { repo: 'me/unbuilt', readme: 'README.md', releases: [] },
			'me/boats/HEAD/README.md': `Boats.\n\n![A ship](media/ship.png)\n\n${long}`,
			'me/unbuilt/HEAD/README.md': 'Few words.',
		},
	});

	// happy-dom's parser leaves a readme's picture at its relative address under DOMPurify, where a browser's and
	// jsdom's point it at its repository
	const { default: purify } = await import('dompurify');
	const { JSDOM } = await import('jsdom');
	const { window: parser } = new JSDOM('');

	mock.module('dompurify', () => ({ default: root => purify(root === globalThis.window ? parser : root) }));
	(await import('../client/data')).forgetLoaded();
	({ default: ModPage } = await import('../client/ModPage'));
});

afterAll(() => restore());

const settle = async until => {
	for (let tried = 0; tried < 50 && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};
const open = async (name, until) => {
	document.body.innerHTML = '';
	history.replaceState(null, '', '/ender-index/');
	page = new ModPage({ appendTo: document.body, host: 'github', owner: 'me', name });
	await settle(() => document.querySelector('.readme')?.textContent.includes(until));
};
const at = selector => document.querySelector(selector);
const picture = () => at('.picture img');
const arrives = (width, height) => {
	for (const [side, size] of Object.entries({ naturalWidth: width, naturalHeight: height }))
		Object.defineProperty(picture(), side, { value: size, configurable: true });
	picture().dispatchEvent(new Event('load'));
};

describe("a mod's first screen", () => {
	test('is its picture and its readme, with getting it and whether it is safe beside them', async () => {
		await open('boats', 'A ship is built');

		expect(Boolean(at('.main .picture img'))).toBe(true);
		expect(at('.main .readme').textContent).toContain('A ship is built');
		expect(at('.aside .get').textContent).toContain('ender add gh:me/boats');
		expect(at('.aside .safety').textContent).toContain('safe?');
		expect(at('.aside .more').textContent).toContain('versions and loaders');
		page.destroy();
	});

	test("leads with its readme's picture and takes it out of the readme it opened", async () => {
		await open('boats', 'A ship is built');
		expect(picture().src).toBe(`${RAW}me/boats/HEAD/media/ship.png`);
		expect(Boolean(at('.readme img'))).toBe(true);

		arrives(1600, 900);
		expect(Boolean(at('.readme img'))).toBe(false);
		expect(Boolean(at('.brief'))).toBe(false);
		page.destroy();
	});

	test('tries the next picture past an icon or one that does not load, and gives the room up after the last', async () => {
		await open('boats', 'A ship is built');
		arrives(256, 256);
		expect(picture().src).toBe(`${RAW}me/boats/HEAD/media/kept.png`);
		expect(Boolean(at('.readme img'))).toBe(true);

		picture().dispatchEvent(new Event('error'));
		expect(Boolean(picture())).toBe(false);
		page.destroy();
	});

	test('names the jar and what it runs on beside its download, not "any version"', async () => {
		await open('boats', 'A ship is built');

		const link = [...document.querySelectorAll('.get a')].find(found => found.textContent.includes('Download the jar'));

		expect(link.getAttribute('href')).toBe(jar.url);
		expect(at('.get').textContent).toContain('boats-1.0.jar');
		expect(at('.get').textContent).toMatch(/Minecraft 26\.3\S* on Fabric/);
		expect(at('.get').textContent).not.toContain('any version');
		page.destroy();
	});

	test('stands across the page for a mod with no readme or picture, or no jar, and says which it lacks', async () => {
		await open('bare', 'no readme');
		expect(at('.readme').textContent).toBe('Its repository has no readme.');
		expect(Boolean(at('.brief'))).toBe(true);
		expect(document.body.textContent).not.toContain('NOASSERTION');
		page.destroy();

		await open('unbuilt', 'Few words');
		expect(Boolean(at('.brief'))).toBe(true);
		expect(at('.get').textContent).toContain('It has no jar to download yet.');
		expect(at('.more').textContent).not.toContain('latest release');
		page.destroy();
	});
});

test('a picture is worth the top of a page when large, and neither an icon nor a badge', async () => {
	const { leads } = await import('../client/ModPage');
	const worth = (naturalWidth, naturalHeight) => leads({ naturalWidth, naturalHeight });

	expect([worth(1920, 1080), worth(1200, 193), worth(800, 800)]).toEqual([true, true, true]);
	expect([worth(512, 512), worth(256, 256), worth(900, 80), worth(0, 0)]).toEqual([false, false, false, false]);
});

test('a picture that links elsewhere, as an advert does, never leads', async () => {
	const { mayLead } = await import('../client/ModPage');
	const [advert, shot, large] = ['ad', 'shot', 'large'].map(name => `https://x.example/${name}.png`);
	const prose = document.createElement('div');

	prose.innerHTML = `<a href="https://host.example/deal"><img src="${advert}"></a><img src="${shot}"><a href="${large}"><img src="${large}"></a>`;

	expect(mayLead([advert, shot, large], prose)).toEqual([shot, large]);
});

test('a picture stays in its readme where the words around it speak of it, or it shares its block', async () => {
	const { liftPicture } = await import('../client/ModPage');
	const url = 'https://x.example/a.png';
	const left = html => {
		const prose = document.createElement('div');

		prose.innerHTML = html;
		liftPicture(prose, url);

		return prose.querySelectorAll('img').length;
	};
	const image = `<img src="${url}">`;

	expect(left(`<p>Short.</p><p><a href="x">${image}</a></p>`)).toBe(0);
	expect(left(`<p>${long.repeat(2)}</p><p>${image}</p>`)).toBe(1);
	expect(left(`<p>As here: ${image}</p>`)).toBe(1);
	expect(left(`<p>${image}<img src="https://x.example/b.png"></p>`)).toBe(2);
});
