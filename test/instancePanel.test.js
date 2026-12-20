import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

const HOUR = 3600000;

const survival = {
	name: 'survival',
	type: 'client',
	minecraft: '26.3',
	loader: { type: 'fabric', version: '0.17.2' },
	active: true,
	playedMs: 3 * HOUR + 5,
	worlds: [{ name: 'Home', folder: 'Home' }],
	servers: [{ name: 'Friends', address: 'mc.example.org' }],
	pack: { source: 'gh:me/family', revision: 'abcdef1234', mods: ['modrinth:sodium'] },
	mods: [
		{ source: 'modrinth', id: 'sodium' },
		{ source: 'modrinth', id: 'lithium' },
	],
	installed: [
		{
			key: 'modrinth:sodium',
			source: 'modrinth',
			id: 'sodium',
			name: 'Sodium 0.6.1',
			version: '0.6.1',
			requested: true,
		},
		{
			key: 'modrinth:lithium',
			source: 'modrinth',
			id: 'lithium',
			name: 'Lithium 0.15',
			version: '0.15',
			requested: true,
		},
	],
	chosen: [],
};
const creative = {
	name: 'creative',
	type: 'client',
	minecraft: '26.2',
	loader: { type: 'vanilla' },
	playedMs: 0,
	mods: [],
	installed: [],
	chosen: [],
};

const responses = {
	'/api/ender': { version: '0.5.4' },
	'/api/instances': [survival, creative].map(({ name, type, minecraft, loader, active }) => ({
		name,
		type,
		minecraft,
		loader,
		active,
	})),
	'/api/instances/survival': survival,
	'/api/instances/creative': creative,
	'/api/jobs': [],
};

const settle = async (until, tries = 50) => {
	for (let tried = 0; tried < tries && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};

let restore;
let local;
let instancePanel;
let instanceFacts;

beforeAll(async () => {
	restore = browser({ responses });
	local = (await import('../client/local')).local;
	// An earlier test file may have left the module's answer to whether ender web serves the page
	local.askAgain();
	({ instancePanel, instanceFacts } = await import('../client/instancePanel'));
});

afterAll(() => {
	// The page's own record of being served by ender is a module's state, which the next test file would inherit
	local.askAgain();
	restore();
});

describe('the instance panel beside the search', () => {
	test('says what the instance is: its game and loader, the pack it follows, its hours and where it is played', () => {
		expect(instanceFacts(survival)).toEqual([
			'Minecraft 26.3 · Fabric 0.17.2 · active',
			'Follows gh:me/family, held at abcdef1',
			'3 hours played',
			'1 world · 1 server',
		]);
		expect(instanceFacts(creative)).toEqual(['Minecraft 26.2 · Vanilla', '0 hours played']);
	});

	test('lists everything the instance installs, grouped as its card on the instances page groups them', async () => {
		const panel = instancePanel(new AbortController().signal);

		document.body.append(panel.elem);
		await settle(() => panel.elem.textContent.includes('Lithium'));

		const text = panel.elem.textContent;

		expect(panel.elem.tagName).toBe('ASIDE');
		expect(panel.elem.classList.contains('available')).toBe(true);
		expect(text).toContain('Installing into');
		expect(text).toContain('Follows gh:me/family');
		expect(text).toContain('From its pack (1)');
		expect(text).toContain('Added to it (1)');
		expect(text).toContain('Sodium');
		expect(panel.elem.querySelector('select').value).toBe('survival');

		panel.elem.remove();
	});

	test('follows the picker to another instance, and says when that one has no mods yet', async () => {
		const panel = instancePanel(new AbortController().signal);

		document.body.append(panel.elem);
		await settle(() => panel.elem.textContent.includes('Lithium'));
		await local.select('creative');
		await settle(() => panel.elem.textContent.includes('No mods chosen yet'));

		expect(panel.elem.textContent).toContain('Minecraft 26.2 · Vanilla');
		expect(panel.elem.textContent).not.toContain('Lithium');
		expect(panel.elem.querySelector('select').value).toBe('creative');

		panel.elem.remove();
		await local.select('survival');
	});

	test('draws again once a job on the instance ends, as a Modrinth install from the search runs one', async () => {
		// On creative, since the job stays in the module's record, which a later test file's survival should not inherit
		const panel = instancePanel(new AbortController().signal);
		const withSodium = { ...creative, mods: survival.mods.slice(0, 1), installed: survival.installed.slice(0, 1) };

		responses['/api/instances/creative'] = withSodium;
		document.body.append(panel.elem);
		await local.select('creative');
		await settle(() => panel.elem.textContent.includes('Sodium'));

		responses['/api/instances/creative/drop'] = {
			job: { id: 'j1', instance: 'creative', state: 'running', title: 'ender drop mr:sodium' },
		};
		responses['/api/jobs/j1?from=0'] = { state: 'done', lines: ['ok Removed sodium'], next: 1 };
		responses['/api/instances/creative'] = creative;

		await local.finished(await local.dropFrom('creative', ['mr:sodium']));
		await settle(() => panel.elem.textContent.includes('No mods chosen yet'), 100);

		expect(panel.elem.textContent).toContain('No mods chosen yet');
		expect(panel.elem.textContent).not.toContain('Sodium');

		panel.elem.remove();
		await local.select('survival');
	});

	test('stays hidden on a page ender web does not serve', async () => {
		local.askAgain();

		const served = responses['/api/ender'];

		delete responses['/api/ender'];

		const panel = instancePanel(new AbortController().signal);

		await settle(() => false, 5);
		expect(panel.elem.classList.contains('available')).toBe(false);
		expect(panel.elem.textContent).toBe('');

		responses['/api/ender'] = served;
		local.askAgain();
	});
});
