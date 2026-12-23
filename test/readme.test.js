import { afterAll, beforeAll, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';

import { browser } from './dom';

let restore;
let renderReadme;

beforeAll(async () => {
	restore = browser();
	({ renderReadme } = await import('../client/readmeProse'));
});

afterAll(() => restore());

const sources = { raw: path => `https://raw.example/${path}`, page: path => `https://example/${path}` };

// Sanitized by jsdom's HTML parser, which parses as a browser does. happy-dom's lets a <button> in a paragraph through
// DOMPurify from 3.4.8 whatever the config, where Chrome's doesn't, so under it this test would check nothing.
const { window: parser } = new JSDOM('');

test('a readme carries no form to post to ender web, which trusts this page', () => {
	for (const tag of [
		'<form action="/api/instances" method="post" enctype="text/plain">Download</form>',
		'<input name=\'{"name":"x"}\' value="y">',
		'<button>Download</button>',
		'<textarea name="x">y</textarea>',
	]) {
		expect(renderReadme(tag, sources, parser)).not.toMatch(/<(form|input|button|textarea)/);
	}

	expect(renderReadme('[a link](docs.md)', sources, parser)).toContain('href="https://example/docs.md"');
});

test("a readme leaves out what its mod's page already says: a top heading naming the mod, and the badge linking to the page", async () => {
	const { readmeNames } = await import('../client/readmeProse');
	const names = readmeNames({ repo: 'fatlard1993/amethyst-door', latest: { mods: [{ name: 'Amethyst Door' }] } });
	const badge =
		'<a href="https://fatlard1993.github.io/ender-index/mod/github/fatlard1993/amethyst-door"><img src="https://fatlard1993.github.io/ender-index/badge.svg" alt="Get it on ender index"></a>';
	const readme = (top, line) =>
		`${top}\n\n${line}\n\nSix amethyst blocks make a door.\n\n# Amethyst Door, again\n\n## Your Geode\n\n![A geode](geode.png)`;

	for (const top of ['# Amethyst Door', 'Amethyst Door\n=============', '# amethyst-door'])
		for (const line of [
			badge,
			'[![Get it on ender index](https://fatlard1993.github.io/ender-index/badge.svg)](https://fatlard1993.github.io/ender-index/mod/github/fatlard1993/amethyst-door)',
		]) {
			const html = renderReadme(readme(top, line), sources, parser, names);
			const page = new JSDOM(html).window.document;

			expect([...page.querySelectorAll('h1, h2')].map(heading => heading.textContent)).toEqual([
				'Amethyst Door, again',
				'Your Geode',
			]);
			expect(html).not.toContain('badge.svg');
			expect(page.querySelector('img').getAttribute('src')).toBe('https://raw.example/geode.png');
			expect(page.querySelector('body > *').textContent).toBe('Six amethyst blocks make a door.');
		}

	expect(renderReadme('# Amethyst Door\n\nText.', sources, parser)).toContain('<h1');
});

test("a readme's headings are at the addresses its host gives them, in any script, repeats numbered, its own ids kept apart", async () => {
	const { headingAt } = await import('../client/readmeProse');
	const html = renderReadme(
		'## Keys & mouse\n\n## 使い方\n\n## Use\n\n## Use\n\n<h2 id="plain-page">Mine</h2>\n\n[to](#使い方) [again](#use-1)',
		sources,
		parser,
	);
	const page = new JSDOM(html).window.document;

	globalThis.CSS ??= { escape: text => text };
	expect([...page.querySelectorAll('h2')].map(heading => heading.id)).toEqual([
		'readme-keys--mouse',
		'readme-使い方',
		'readme-use',
		'readme-use-1',
		'readme-plain-page',
	]);
	expect(headingAt(page, '#keys--mouse').textContent).toBe('Keys & mouse');
	expect(headingAt(page, `#${encodeURIComponent('使い方')}`).textContent).toBe('使い方');
	expect(headingAt(page, '')).toBeUndefined();
	expect([...page.querySelectorAll('a')].map(link => decodeURIComponent(link.getAttribute('href')))).toEqual([
		'#readme-使い方',
		'#readme-use-1',
	]);
});
