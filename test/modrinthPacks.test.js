import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

let restore;
let packs;
let search;

beforeAll(async () => {
	restore = browser();
	packs = await import('../client/packs');
	search = await import('../client/search');
});

afterAll(() => restore());

const listed = extra => ({
	repo: 'maker/pack',
	host: 'github',
	name: 'Pack',
	formats: ['mrpack'],
	minecraft: '1.21.1',
	loader: 'fabric',
	count: 2,
	matched: [],
	faces: [],
	install: 'ender import https://cdn.modrinth.com/data/P/versions/2/pack.mrpack',
	...extra,
});

describe('a modpack listed from Modrinth', () => {
	test("its card is outlined, says it is on Modrinth and not from source, shows Modrinth's picture and downloads, and links its page there", () => {
		const card = packs.packCard(
			listed({ host: 'modrinth', downloads: 50_000, picture: 'https://cdn.modrinth.com/data/P/icon.png' }),
		).elem;

		expect(card.textContent).toContain('On Modrinth, not from source');
		expect(card.textContent).toContain('50,000 downloads on Modrinth');
		expect(card.textContent).toContain('on Modrinth');
		expect(card.querySelector('img').getAttribute('src')).toBe('https://cdn.modrinth.com/data/P/icon.png');
		expect([...card.querySelectorAll('a')].map(link => link.getAttribute('href'))).toContain(
			'https://modrinth.com/modpack/pack',
		);
		expect(card.style.borderStyle || card.style.border).toContain('dashed');
	});

	test('a pack read from its source has none of that', () => {
		const card = packs.packCard(listed({ stars: 3 })).elem;

		expect(card.textContent).not.toContain('On Modrinth');
		expect(card.style.border ?? '').not.toContain('dashed');
	});

	test('comes after packs from their source with as many stars, and before fewer downloaded Modrinth packs', () => {
		const order = search
			.sortPacks([
				listed({ repo: 'a/few', host: 'modrinth', downloads: 10 }),
				listed({ repo: 'b/source', stars: 0 }),
				listed({ repo: 'c/many', host: 'modrinth', downloads: 1000 }),
				listed({ repo: 'd/starred', stars: 5 }),
			])
			.map(pack => pack.repo);

		expect(order).toEqual(['d/starred', 'b/source', 'c/many', 'a/few']);
	});
});
