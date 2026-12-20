import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { browser } from './dom';

let restore;
let versions;

beforeAll(async () => {
	restore = browser({
		responses: {
			'/api/instances/family/revisions': {
				held: null,
				revisions: [
					{
						revision: 'bbbbbbb',
						at: '2026-12-08T12:00:00Z',
						minecraft: '26.4',
						mods: 3,
						changes: { added: ['gh:a/new'], dropped: [], changed: [] },
					},
					{ revision: 'aaaaaaa', at: '2026-12-01T12:00:00Z', minecraft: '26.4', mods: 2 },
				],
			},
		},
	});
	versions = await import('../client/packVersions');
});

afterAll(() => restore?.());

describe("an instance's pack versions", () => {
	test('are offered for a pack in a gist or a GitHub repository, which keep their history', () => {
		expect(versions.keepsVersions({ pack: { source: 'gist:abc' } })).toBe(true);
		expect(versions.keepsVersions({ pack: { source: 'gh:owner/repo' } })).toBe(true);
		expect(versions.keepsVersions({ pack: { source: 'https://example.com/pack.toml' } })).toBe(false);
		expect(versions.keepsVersions({ pack: { source: '/home/me/pack.json' } })).toBe(false);
		expect(versions.keepsVersions({})).toBe(false);
	});

	test('say when each was saved and what it plays on, and which the card plays', () => {
		expect(versions.versionFacts({ at: '2026-12-08T12:00:00Z', minecraft: '26.3', version: '4', mods: 10 })).toBe(
			'Dec 8, 2026 · Minecraft 26.3 · pack 4 · 10 mods',
		);
		expect(versions.versionFacts({ at: '2026-12-08T12:00:00Z', minecraft: '26.4', mods: 1 })).toBe(
			'Dec 8, 2026 · Minecraft 26.4 · 1 mod',
		);
		expect(versions.versionFacts({ at: '2026-12-08T12:00:00Z', unreadable: true })).toBe(
			'Dec 8, 2026 · could not be read',
		);
		expect(versions.playingLine({ pack: { source: 'gist:abc', revision: '6da902a43db4' } })).toBe(
			'Pack held at 6da902a',
		);
		expect(versions.playingLine({ pack: { source: 'gist:abc', revision: null } })).toBe('Newest pack version');
	});

	test('ask before going back to an older Minecraft, by the numbers of its version', () => {
		expect(versions.olderThan('26.3', '26.4')).toBe(true);
		expect(versions.olderThan('26.10', '26.4')).toBe(false);
		expect(versions.olderThan('26.4', '26.4')).toBe(false);
		expect(versions.olderThan('1.21.11', '26.1')).toBe(true);
	});

	test('say under each what it changed from the one before, as ender revision says it', async () => {
		const { toggle, panel } = versions.packVersions(
			{ name: 'family', minecraft: '26.4', pack: { source: 'gist:abc' } },
			() => {},
		);

		document.body.append(toggle.elem, panel.elem);
		toggle.elem.click();

		for (let tried = 0; tried < 50 && !panel.elem.textContent.includes('adds'); ++tried)
			await new Promise(resolve => setTimeout(resolve, 20));

		expect(panel.elem.textContent).toContain('adds gh:a/new');
		expect(panel.elem.textContent.match(/adds|drops|the same mods/g)).toHaveLength(1);
	});
});
