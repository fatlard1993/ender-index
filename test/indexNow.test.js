import { describe, expect, test } from 'bun:test';

import { sitePages } from '../scripts/buildSite';
import {
	INDEXNOW_KEY,
	KEY_FILE,
	MANIFEST_FILE,
	MOST_PER_REQUEST,
	changedAddresses,
	submissions,
} from '../scripts/indexNow';

const SITE = 'https://fatlard1993.github.io/ender-index/';

const shell =
	'<!doctype html><html><head><title>ender index</title><base href="/" /><meta name="description" content="x" /></head><body></body></html>';

const build = mods => sitePages({ shell, site: SITE, mods, packs: [] });

const mod = (repo, description) => ({ repo, host: 'github', stars: 1, description, latest: { mods: [{ name: repo }] } });

describe('IndexNow', () => {
	test('a key IndexNow takes, served under the site, so it vouches for the pages there', () => {
		const pages = build([]);

		expect(INDEXNOW_KEY).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
		expect(pages.get(KEY_FILE)).toBe(INDEXNOW_KEY);
		expect(submissions([`${SITE}packs`], SITE)[0]).toEqual({
			host: 'fatlard1993.github.io',
			key: INDEXNOW_KEY,
			keyLocation: `${SITE}${KEY_FILE}`,
			urlList: [`${SITE}packs`],
		});
	});

	test('fingerprints every page the sitemap lists, and nothing else', () => {
		const pages = build([mod('a/one', 'One'), { ...mod('old/gone', 'Gone'), archived: true }]);
		const listed = pages.get('sitemap.xml').match(/(?<=<loc>)[^<]+/g);
		const printed = Object.keys(JSON.parse(pages.get(MANIFEST_FILE))).map(path => new URL(path, SITE).href);

		expect(printed.toSorted()).toEqual(listed.toSorted());
	});

	test("sends only a page that is new or says something else, not one whose site's scripts alone were renamed", () => {
		const before = JSON.parse(build([mod('a/one', 'One'), mod('a/two', 'Two')]).get(MANIFEST_FILE));
		const after = JSON.parse(
			sitePages({
				shell: shell.replace('<title>', '<script src="./chunk-new.js"></script><title>'),
				site: SITE,
				mods: [mod('a/one', 'One'), mod('a/two', 'Two, now with more'), mod('b/three', 'Three')],
				packs: [],
			}).get(MANIFEST_FILE),
		);

		expect(changedAddresses(before, after, SITE).filter(address => address.includes('/mod/'))).toEqual([
			`${SITE}mod/github/a/two`,
			`${SITE}mod/github/b/three`,
		]);
		expect(changedAddresses(before, before, SITE)).toEqual([]);
	});

	test('sends nothing on the first deploy, with no manifest live to compare with', () => {
		const current = JSON.parse(build([mod('a/one', 'One')]).get(MANIFEST_FILE));

		expect(changedAddresses(undefined, current, SITE)).toEqual([]);
		expect(changedAddresses({}, current, SITE)).toEqual([]);
		expect(changedAddresses('not a manifest', current, SITE)).toEqual([]);
	});

	test('asks in requests of at most the number IndexNow takes, and none for no change', () => {
		const addresses = Array.from({ length: MOST_PER_REQUEST * 2 + 1 }, (_, at) => `${SITE}mod/github/a/${at}`);
		const bodies = submissions(addresses, SITE);

		expect(bodies.map(body => body.urlList.length)).toEqual([MOST_PER_REQUEST, MOST_PER_REQUEST, 1]);
		expect(bodies.flatMap(body => body.urlList)).toEqual(addresses);
		expect(submissions([], SITE)).toEqual([]);
	});
});
