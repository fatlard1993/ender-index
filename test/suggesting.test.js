import { describe, expect, test } from 'bun:test';

import { enough, offered } from '../client/suggestOffer';

describe("an instance card's offer to suggest its mods", () => {
	test('lists the mods ender suggest offers, from the first mark on, and only two or more', () => {
		const mods = ['github:caffeine/sodium', 'codeberg:me/minimap'];

		expect(offered({ mark: 10, mods })).toEqual(mods);
		expect(offered({ mark: null, mods })).toEqual([]);
		expect(offered({ mark: 50, mods: mods.slice(0, 1) })).toEqual([]);
		expect(offered(undefined)).toEqual([]);
	});

	test('sends a pick of two or more', () => {
		expect(enough(new Set(['a']))).toBe(false);
		expect(enough(new Set(['a', 'b']))).toBe(true);
	});
});
