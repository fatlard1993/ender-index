import { afterAll, beforeAll, expect, test } from 'bun:test';

import { browser } from './dom';

const pack = {
	host: 'github',
	repo: 'me/family',
	name: 'Family',
	count: 2,
	matched: ['github:a/lithium'],
	formats: ['ender'],
	stars: 4,
	pushed: '2026-12-01T00:00:00Z',
	install: 'ender import gh:me/family',
	mods: [
		{ key: 'github:a/lithium', name: 'lithium' },
		{ name: 'Sodium', jar: 'modrinth', modrinth: 'sodium' },
	],
};
const lithium = {
	repo: 'a/lithium',
	host: 'github',
	stars: 1,
	latest: { tag: '1', mods: [{ loader: 'fabric', id: 'lithium', name: 'Lithium' }], capabilities: [] },
};

let restore;
let release;
let page;

beforeAll(async () => {
	restore = browser({
		responses: {
			'/search.json': [lithium],
			'/pack-pages/me/family.json': pack,
			'me/family/HEAD/README.md': `# Family\n\nA pack to play with the children.\n\n${'Everyone builds a farm. '.repeat(30)}`,
		},
	});
	(await import('../client/data')).forgetLoaded();

	// The listing is long in loading: held back until a test lets it come
	const real = globalThis.fetch;
	const held = new Promise(resolve => (release = resolve));

	globalThis.fetch = async (request, options) => {
		if (String(request?.url ?? request).endsWith('/search.json')) await held;

		return real(request, options);
	};
});
afterAll(() => {
	page?.destroy();
	restore();
});

const settle = async until => {
	for (let tried = 0; tried < 50 && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};
const at = selector => document.querySelector(selector);
const tab = id => at(`[data-tab="${id}"]`);

test('a pack opens on its readme, with importing it and what is in it beside, before the mods have loaded', async () => {
	const { default: PackPage } = await import('../client/PackPage');
	const { plainPackPage } = await import('../scripts/buildSite');

	document.body.innerHTML = '';
	page = new PackPage({ appendTo: document.body, host: 'github', owner: 'me', name: 'family' });
	await settle(() => at('.readme')?.textContent.includes('children'));

	expect(at('.main .readme').textContent).toContain('A pack to play with the children.');
	expect(at('.aside .get').textContent).toContain(pack.install);
	expect(at('.aside .answer').textContent).toContain('1 in the index');
	expect(tab('overview').getAttribute('aria-selected')).toBe('true');
	expect(document.title).toStartWith('Family mod list');

	const asked = at('.answer h2').textContent;

	expect(asked).toBe('What mods are in Family?');
	expect(plainPackPage(pack, new Map([['github:a/lithium', lithium]]))).toContain(`<h2>${asked}</h2>`);
	expect(document.body.textContent).toContain('More packs by me');
	expect(document.body.textContent).not.toContain('Lithium');
});

test('its button for all of its mods opens their tab, filled once the listing has loaded', async () => {
	release();
	await settle(() => document.body.textContent.includes('Lithium'));

	[...document.querySelectorAll('.answer button')].find(button => button.textContent === 'See all 2 mods').click();
	expect(tab('mods').getAttribute('aria-selected')).toBe('true');
	expect(document.getElementById(tab('mods').getAttribute('aria-controls')).textContent).toContain('Lithium');
});

test('a pack none of whose mods has a face shows the first letter of its name', async () => {
	const { packFace } = await import('../client/packs');

	expect(packFace({ name: 'family', faces: [] }, 96).elem.textContent).toBe('F');
	expect(packFace({ name: 'family', faces: [{ host: 'github', repo: 'a/b' }] }, 96).elem.textContent).toBe('');
});
