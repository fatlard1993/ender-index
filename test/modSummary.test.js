import { describe, expect, test } from 'bun:test';

import { safetySection, versionsSection } from '../client/modSummary';
import { modHeadline } from '../client/pageTitle';
import { modSchema } from '../scripts/buildSite';

describe("a mod's answer to whether it is safe", () => {
	const alarmed = {
		repo: 'copy/client',
		host: 'github',
		replaced: true,
		latest: {
			capabilities: ['network', 'exec'],
			knownBad: ['a payload reported and confirmed'],
			secrets: ['discord'],
			gained: ['exec'],
		},
	};
	const ALARMS = ['known-bad list', "Discord's login token", 'New in its latest release', 'changed after publishing'];

	test('says what the alarms of a page say, where nothing above it does', () => {
		const said = safetySection(alarmed, 'Client');

		for (const alarm of ALARMS) expect(said).toContain(alarm);
	});

	test('leaves them to the alarms above it, and still lays out every finding', () => {
		const said = safetySection(alarmed, 'Client', { alarmsShown: true });

		for (const alarm of ALARMS) expect(said).not.toContain(alarm);
		expect(said).toContain('<h2>Is Client safe?</h2>');
		expect(said).toContain('<li>It starts other programs:');
		expect(said).toContain('<li>It talks to the internet:');
	});
});

describe("a mod's versions for each loader", () => {
	const sodium = {
		repo: 'CaffeineMC/sodium',
		host: 'github',
		targets: [
			{ loader: 'fabric', minecraft: '1.21.x' },
			{ loader: 'fabric', minecraft: '1.20.1' },
			{ loader: 'fabric' },
		],
	};

	test('names the versions its jars name, without any version beside them, as though it covered every one', () => {
		expect(versionsSection(sodium, 'Sodium')).toContain('<li>Sodium for Fabric: Minecraft 1.21.x, 1.20.1</li>');
		expect(modSchema(sodium)('https://x.example/').keywords).toBe('Fabric, 1.21.x, 1.20.1');
	});

	test('says any version for a loader whose jars name none', () => {
		expect(versionsSection({ ...sodium, targets: [{ loader: 'quilt' }] }, 'Sodium')).toContain(
			'<li>Sodium for Quilt: Minecraft any version</li>',
		);
	});
});

describe('a mod its author publishes newer builds of on Modrinth', () => {
	const sodium = {
		repo: 'CaffeineMC/sodium',
		host: 'github',
		targets: [{ loader: 'fabric', minecraft: '1.21.x' }],
		latest: { mods: [{ name: 'Sodium' }], capabilities: [] },
	};
	const newer = { ...sodium, modrinth: { slug: 'sodium', minecraft: '1.21.11', loaders: ['fabric', 'neoforge'] } };

	test('says what Modrinth has it for, as builds the index has not read, with a link to its page there', () => {
		expect(versionsSection(newer, 'Sodium')).toContain('<p>What its releases on GitHub name.</p>');
		expect(versionsSection(newer, 'Sodium')).toContain(
			'<p>On Modrinth, its author publishes it for Minecraft 1.21.11 on Fabric and NeoForge: builds the index has not read or scanned. <a href="https://modrinth.com/mod/sodium">Its Modrinth page</a></p>',
		);
	});

	test('leaves the newest version its jars name out of its title, where it would read as out of date', () => {
		expect(modHeadline(sodium)).toBe('Is Sodium safe? Jar scan, Fabric, up to Minecraft 1.21');
		expect(modHeadline(newer)).toBe('Is Sodium safe? Jar scan, Fabric versions');
	});

	test('says nothing of Modrinth where it has nothing newer than the jars here', () => {
		const same = { ...sodium, modrinth: { slug: 'sodium', minecraft: '1.21', loaders: ['fabric'] } };

		expect(versionsSection(same, 'Sodium')).not.toContain('Modrinth page');
		expect(versionsSection(same, 'Sodium')).toContain('A build its author publishes only elsewhere, as on Modrinth');
		expect(modHeadline(same)).toBe('Is Sodium safe? Jar scan, Fabric, up to Minecraft 1.21');
	});
});
