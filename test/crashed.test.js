import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

const diagnosis = {
	launch: { code: 1 },
	findings: [
		{
			rule: 'mod-crashed',
			said: 'A mod crashed as the game loaded it',
			mods: [{ modId: 'sodium', key: 'modrinth:sodium', spec: 'mr:sodium', version: '0.6.1', was: '0.6.0' }],
			fix: ['ender add mr:sodium@0.6.0'],
		},
	],
	changes: { changed: [{ key: 'modrinth:sodium', from: '0.6.0', to: '0.6.1' }], added: [], removed: [] },
	shareable: true,
};
const responses = { '/api/instances/survival/crash': diagnosis };

const settle = async (until, tries = 50) => {
	for (let tried = 0; tried < tries && !until(); ++tried) await new Promise(resolve => setTimeout(resolve, 20));
};

let restore;
let crashed;
let page;
let asked = 0;

beforeAll(async () => {
	restore = browser({ responses });

	const answer = globalThis.fetch;

	globalThis.fetch = async (address, options = {}) => {
		if (String(address).endsWith('/crash')) ++asked;

		return answer(address, options);
	};

	crashed = await import('../client/crashed');
	page = await import('../client/InstancesPage');
});

afterAll(() => restore?.());

describe('why a game crashed, on its card', () => {
	test('is read only after a launch whose game did not close on its own', () => {
		const launching = [':: Launching survival as Chase', 'java ...'];

		expect(page.crashedLaunch({ state: 'failed', lines: launching })).toBe(true);
		expect(page.crashedLaunch({ state: 'done', lines: launching })).toBe(false);
		expect(page.crashedLaunch({ state: 'failed', lines: [':: Syncing survival'] })).toBe(false);
	});

	test("shows ender crash's finding, the mod by where it came from and the build that worked, and the command to copy", async () => {
		const { panel, show } = crashed.crashPanel('survival');

		document.body.append(panel.elem);
		show({ id: 'a', state: 'failed' }, true);
		show({ id: 'a', state: 'failed' }, true);
		await settle(() => panel.elem.textContent.includes('ender crash survival'));

		expect(panel.elem.textContent).toContain('A mod crashed as the game loaded it');
		expect(panel.elem.textContent).toContain('mr:sodium 0.6.1, was 0.6.0 when it last worked');
		expect(panel.elem.textContent).toContain('ender add mr:sodium@0.6.0');
		expect(panel.elem.textContent).toContain('ender crash survival --share');
		expect(asked).toBe(1);

		show({ id: 'b', state: 'done' }, false);

		expect(panel.elem.textContent).toBe('');
	});
});

test('offers to tell the index only of a crash ender crash says it can tell', () => {
	expect(crashed.shareCommand('survival', diagnosis)).toBe('ender crash survival --share');
	expect(crashed.shareCommand('survival', { ...diagnosis, shareable: false })).toBeUndefined();
	expect(crashed.shareCommand('survival', { findings: [] })).toBeUndefined();
});

describe('an update left for its player to review', () => {
	test('shows what it would change, read from the launch, and a button that takes it and plays', () => {
		const job = {
			instance: 'survival',
			state: 'done',
			lines: [
				':: Reading what an update would change in survival, for you to review',
				':: An update would change survival:',
				'  ~ modrinth:sodium 0.6.1 -> 0.6.2',
				'  + github:a/new 1.0',
				'An update is waiting for your review: "ender launch survival --update --reviewed" takes it',
				':: Launching survival as Chase',
			],
		};
		const [offer] = page.updateWaitingOffer(job, () => {});

		expect(offer.elem.textContent).toContain('An update to survival is waiting for your review.');
		expect(offer.elem.textContent).toContain('~ modrinth:sodium 0.6.1 -> 0.6.2');
		expect(offer.elem.textContent).toContain('+ github:a/new 1.0');
		expect(offer.elem.querySelector('button').textContent).toBe('Update and play');
	});
});
