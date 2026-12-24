import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';
import { comparePacks, sameAs } from '../client/packMods';

const pack = {
	name: 'Mine',
	host: 'gist',
	repo: 'me/abc',
	minecraft: '26.4',
	loader: 'fabric',
	mods: [
		{ name: 'gh:a/lib', key: 'github:a/lib' },
		{ name: 'Sodium', jar: 'modrinth', modrinth: 'sodium' },
		{ name: 'Only Mine', jar: 'curseforge', curseforge: '111' },
		{ name: 'Hand Made', jar: 'none' },
	],
	extras: [{ kind: 'shaderpacks', name: 'BSL', jar: 'modrinth', modrinth: 'bsl' }],
};
const other = {
	name: 'Theirs',
	host: 'github',
	repo: 'them/pack',
	minecraft: '26.4',
	loader: 'fabric',
	mods: [
		{ name: 'A Lib', key: 'github:a/lib' },
		{ name: 'Sodium (Fabric)', file: 'sodium-0.7.jar', jar: 'modrinth', modrinth: 'sodium' },
		{ name: 'hand made', jar: 'none' },
		{ name: 'Only Theirs', jar: 'modrinth', modrinth: 'theirs' },
	],
};

describe('two packs set side by side', () => {
	test('match a mod by the index, then its Modrinth or CurseForge project, then its name, whatever each pack calls it', () => {
		const { onlyHere, onlyThere, both, sameGame } = comparePacks(pack, other);

		expect(onlyHere.map(row => row.mod.name)).toEqual(['BSL', 'Only Mine']);
		expect(onlyThere.map(row => row.mod.name)).toEqual(['Only Theirs']);
		expect(both.map(row => row.mod.name)).toEqual(['gh:a/lib', 'Hand Made', 'Sodium']);
		expect(sameGame).toBe(true);
		expect(comparePacks(pack, { ...other, loader: 'quilt' }).sameGame).toBe(false);
		expect(sameAs({ kind: 'resourcepacks', name: 'Sodium' })).not.toBe(sameAs({ name: 'Sodium' }));
	});
});

describe('Compare on a pack page', () => {
	let restore;

	beforeAll(() => {
		restore = browser({ responses: {} });
	});

	afterAll(() => restore());

	test('each count and name every mod of a CurseForge manifest, which gives only the numbers of its projects', async () => {
		const numbered = {
			name: 'Numbers',
			host: 'github',
			repo: 'me/numbers',
			count: 3,
			mods: ['417645', '556795', '238222'].map(curseforge => ({ curseforge, jar: 'curseforge' })),
		};
		const { modsPanel } = await import('../client/PackPage');
		const { plainPackPage } = await import('../scripts/buildSite');
		const panel = modsPanel(numbered, new Map());

		expect([...panel.elem.querySelectorAll('h3')].map(title => title.textContent)).toEqual([
			'CurseForge project 238222',
			'CurseForge project 417645',
			'CurseForge project 556795',
		]);
		expect(plainPackPage(numbered, new Map())).toContain('And 3 more the pack names only by number on CurseForge.');
		expect(comparePacks(numbered, { ...numbered, mods: numbered.mods.slice(1) }).onlyHere).toHaveLength(1);
	});

	test('lists what only each has and counts what both do, those shown at a press', async () => {
		const { comparison } = await import('../client/PackPage');
		const holder = document.createElement('div');

		for (const part of comparison(pack, other, new Map())) holder.append(part.elem);

		const text = holder.textContent;

		expect(text).toContain('Beside Theirs');
		expect(text).toContain('Both play on Minecraft 26.4, Fabric');
		expect(text).toContain('Only in Mine (2)');
		expect(text).toContain('Only in Theirs (1)');
		expect(text).toContain('In both (3)');
		expect(text).not.toContain('Hand Made');

		[...holder.querySelectorAll('button')].find(button => button.textContent === 'Show them').click();

		expect(holder.textContent).toContain('Hand Made');
		expect(holder.querySelectorAll('button')).toHaveLength(0);

		const apart = document.createElement('div');

		for (const part of comparison(pack, { ...other, minecraft: '26.3', mods: [] }, new Map())) apart.append(part.elem);

		expect(apart.textContent).toContain('Mine plays on Minecraft 26.4, Fabric, Theirs on Minecraft 26.3, Fabric');
		expect(apart.textContent).toContain('They have nothing in common.');
	});
});
