import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

const KEY = 'ab'.repeat(32);

let restore;
let local;

beforeAll(async () => {
	restore = browser({ responses: {} });
	local = await import('../client/local');
});

afterAll(() => restore());

describe('the key ender web hands its page', () => {
	test('sends nothing before the page is handed a key, as on the hosted index', () => {
		expect(local.keyHeaders()).toEqual({});
	});

	test('takes it from the address ender web opened, keeps it, and takes it out of the address', () => {
		const kept = [];
		const replaced = [];

		local.takeKey({
			place: { hash: `#ender-key=${KEY}`, pathname: '/mod/github/a/b', search: '?minecraft=26.3' },
			keep: (name, value) => kept.push([name, value]),
			replace: url => replaced.push(url),
		});

		expect(kept).toEqual([['ender-web:key', KEY]]);
		expect(replaced).toEqual(['/mod/github/a/b?minecraft=26.3']);
		expect(local.keyHeaders()).toEqual({ 'x-ender-key': KEY });
	});

	test("leaves any other fragment alone, a shared route's or a heading's", () => {
		const replaced = [];

		for (const hash of ['#/mod/github/a/b', '#installing', '#ender-key=not hex', ''])
			local.takeKey({ place: { hash, pathname: '/', search: '' }, keep: () => {}, replace: url => replaced.push(url) });

		expect(replaced).toEqual([]);
		expect(local.keyHeaders()).toEqual({ 'x-ender-key': KEY });
	});
});
