import { describe, expect, test } from 'bun:test';

import { docRoute } from '../client/repoDocs';
import { modPath } from '../client/search';
import { sitePages } from '../scripts/buildSite';

describe("a document's page", () => {
	const site = 'https://x.example/ender-index/';
	const mod = (repo, name, extra) => ({
		repo,
		host: 'github',
		stars: 3,
		license: 'MIT',
		latest: { tag: '1', mods: [{ id: 'x', name }], capabilities: [] },
		...extra,
	});
	const mods = [mod('me/boats', 'Boats'), mod('you/golems', 'Golems'), mod('me/quiet', 'Quiet', { stars: 0 })];
	const doc = {
		path: 'docs/ferries.md',
		title: 'Ferries',
		text: [
			'# Ferries',
			'',
			'A golem can take the helm and sail a ship to a place by its name.',
			'',
			'[Golems](https://github.com/You/golems/blob/main/docs/work.md#pay) [sail](sailing.md#fast) [code](../src/A.java)',
			'[none](https://github.com/no/one) [bad](javascript:alert(1)) ![pier](pier.png)',
			'',
			'<script>alert(1)</script><img src=x onerror=alert(1)>',
			'',
			'## Name <b onclick="x()">the</b> "berths"',
		].join('\n'),
	};
	const docs = new Map([
		['github:me/boats', [doc, { path: 'docs/sailing.md', title: 'Sailing', text: '# Sailing' }]],
		['github:me/quiet', [doc]],
	]);
	const pages = sitePages({
		shell:
			'<title>ender index</title>\n<base href="/" />\n<meta name="description" content="x" />\n</head>\n<body></body>',
		site,
		mods,
		packs: [],
		docs,
	});
	const page = pages.get('mod/github/me/boats/docs/ferries.html');

	test('has its own title, description and address, and is in the sitemap and linked from its mod', () => {
		expect(page).toContain('<title>Ferries - Boats docs - ender index</title>');
		expect(page).toContain('content="A golem can take the helm and sail a ship to a place by its name."');
		expect(page).toContain(`<link rel="canonical" href="${site}mod/github/me/boats/docs/ferries" />`);
		expect(page).toContain('sail a ship to a place by its name.</p>');
		expect(pages.get('sitemap.xml')).toContain(`<loc>${site}mod/github/me/boats/docs/ferries</loc>`);
		expect(pages.get('mod/github/me/boats.html')).toContain(
			'<h2>Boats docs</h2><ul><li><a href="./mod/github/me/boats/docs/ferries">Ferries</a></li>',
		);
		expect(docRoute(mods[0], doc.path)).toBe(`${modPath(mods[0])}/docs/ferries`);
	});

	test("leads its links to the index's own pages, and the rest to their hosts", () => {
		expect(page).toContain('<a href="./mod/github/you/golems/docs/work#pay">Golems</a>');
		expect(page).toContain('<a href="./mod/github/me/boats/docs/sailing#fast">sail</a>');
		expect(page).toContain('<a href="https://github.com/me/boats/blob/HEAD/docs/../src/A.java">code</a>');
		expect(page).toContain('<a href="https://github.com/no/one">none</a>');
		expect(page).toContain('<img src="https://raw.githubusercontent.com/me/boats/HEAD/docs/pier.png" alt="pier"');
	});

	test('carries nothing of its markup that could run', () => {
		const body = page.slice(page.indexOf('<article>'), page.indexOf('</article>'));

		expect(body).not.toMatch(/<script|onerror|onclick|javascript:/i);
		expect(body).toContain('<h2 id="name--the--berths">');
	});

	test('is written only for a mod whose own page search engines are offered', () => {
		expect([...pages.keys()].filter(file => file.includes('/quiet/'))).toEqual([]);
		expect([...pages.keys()].filter(file => file.includes('/boats/'))).toHaveLength(2);
	});
});
