import { describe, expect, test } from 'bun:test';

import { asksNow, enough, offered, offersSuggesting, shownFirst } from '../client/suggestOffer';

describe("an instance card's offer to suggest its mods", () => {
	test('lists the mods ender suggest offers at any hour, only two or more', () => {
		const mods = ['github:caffeine/sodium', 'codeberg:me/minimap'];

		expect(offered({ mark: null, mods })).toEqual(mods);
		expect(offered({ mark: 50, mods: mods.slice(0, 1) })).toEqual([]);
		expect(offered(undefined)).toEqual([]);
	});

	test('opens on the ask at 50 and 100 hours, and is a press away on any other client', () => {
		const at = hours => ({ type: 'client', playedMs: hours * 3_600_000 });

		expect([5, 10, 50, 99, 100, 250].map(hours => asksNow(at(hours)))).toEqual([false, false, true, true, true, false]);
		expect(asksNow({ type: 'server', playedMs: 50 * 3_600_000 })).toBe(false);
		expect(offersSuggesting(at(0))).toBe(true);
		expect(offersSuggesting({ type: 'server' })).toBe(false);
	});

	test('shows the first few of a long list, the rest a press away', () => {
		expect(shownFirst({ mods: ['a', 'b', 'c'], short: 2 })).toEqual({ first: ['a', 'b'], rest: ['c'] });
		expect(shownFirst({ mods: ['a'], short: 2 })).toEqual({ first: ['a'], rest: [] });
	});

	test('sends a pick of two or more', () => {
		expect(enough(new Set(['a']))).toBe(false);
		expect(enough(new Set(['a', 'b']))).toBe(true);
	});
});
