import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

const HOUR = 3_600_000;

let restore;
let made;

beforeAll(async () => {
	restore = browser();
	made = await import('../client/madeBy');
});

afterAll(() => restore?.());

describe("who made an instance's mods, on its card", () => {
	test('is named once a client has been played ten hours, and never for a server', () => {
		expect(made.showsMakers({ type: 'client', playedMs: 10 * HOUR })).toBe(true);
		expect(made.showsMakers({ type: 'client', playedMs: 10 * HOUR - 1 })).toBe(false);
		expect(made.showsMakers({ type: 'client' })).toBe(false);
		expect(made.showsMakers({ type: 'server', playedMs: 100 * HOUR })).toBe(false);
	});

	test('is headed by the hours played and how many of its authors take support', () => {
		expect(made.makersLine(12.5 * HOUR, 3)).toBe('12 hours played. 3 authors of its mods take support:');
		expect(made.makersLine(10 * HOUR, 1)).toBe('10 hours played. One author of its mods takes support:');
	});
});
