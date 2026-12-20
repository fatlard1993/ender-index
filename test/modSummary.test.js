import { describe, expect, test } from 'bun:test';

import { safetySection } from '../client/modSummary';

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
