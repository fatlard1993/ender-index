import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

let restore;
let into;

beforeAll(async () => {
	restore = browser();
	into = await import('../client/launchInto');
});

afterAll(() => restore());

const family = {
	name: 'family',
	worlds: [
		{ folder: 'New World (1)', name: 'Skyblock', lastPlayed: 2_000 },
		{ folder: 'New World', name: 'Our Farm', lastPlayed: 1_000 },
	],
	servers: [
		{ name: 'Family', address: 'play.family.example:25570' },
		{ name: '', address: 'bare.example' },
	],
	joins: null,
};

const optionsOf = select => [...select.elem.querySelectorAll('option')].map(option => [option.value, option.label]);
const valueOf = select => select.elem.querySelector('select')?.value ?? select.elem.value;

describe('where a launch goes', () => {
	test('offers the title screen, each world in the order ender lists them, then each server by its name and address, a nameless one by its address alone', () => {
		const [choice] = into.launchInto(family, { into: '' });

		expect(optionsOf(choice)).toEqual([
			['', 'opens at the title screen'],
			['world:New World (1)', 'opens the world Skyblock'],
			['world:New World', 'opens the world Our Farm'],
			['server:play.family.example:25570', 'joins the server Family (play.family.example:25570)'],
			['server:bare.example', 'joins the server bare.example'],
		]);
	});

	test('asks ender for a world by its folder and a server by its whole address, and for neither by default', () => {
		expect(into.intoOf('world:New World (1)')).toEqual({ world: 'New World (1)' });
		expect(into.intoOf('server:play.family.example:25570')).toEqual({ server: 'play.family.example:25570' });
		expect(into.intoOf('')).toEqual({});
	});

	test('keeps the choice across the card being drawn again, and lets one go whose world is gone', () => {
		const open = { into: 'world:New World' };

		expect(valueOf(into.launchInto(family, open)[0])).toBe('world:New World');

		const gone = { into: 'world:Deleted' };

		into.launchInto(family, gone);
		expect(gone.into).toBe('');
	});

	test('says the server an instance is set to join is what it does unless told, and offers nothing with nowhere else to go', () => {
		const [choice] = into.launchInto({ ...family, joins: 'play.family.example' }, { into: '' });

		expect(optionsOf(choice)[0]).toEqual(['', 'joins the server play.family.example, as it is set to']);
		expect(into.launchInto({ name: 'fresh', worlds: [], servers: [], joins: null }, { into: '' })).toEqual([]);
		expect(into.launchInto({ name: 'old ender' }, { into: '' })).toEqual([]);
	});
});
