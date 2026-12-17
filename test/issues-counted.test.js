import { describe, expect, test } from 'bun:test';

import { trackerLine } from '../client/tracker';
import { repoOf, repositoriesQuery } from '../src/graphqlRepos';
import { holdCounts, issuesOf } from '../src/record';

// Sodium's open issues by label, as GitHub answered them
const SODIUM = {
	enabled: true,
	open: 168,
	pulls: 16,
	labels: [
		['T-bug', 62],
		['T-enhancement', 59],
		['T-crash', 4],
		['S-cannot-repro', 5],
		['A-vanilla-issue', 9],
		['F-good-first-issue', 9],
		['S-needs-triage', 26],
	].map(([name, open]) => ({ name, open })),
};

describe("a mod's open issues", () => {
	test('are asked for with its details, and read into its repository', () => {
		const query = repositoriesQuery(['me/shiny'], 30);
		const node = {
			nameWithOwner: 'me/shiny',
			hasIssuesEnabled: true,
			openIssues: { totalCount: 3 },
			openPulls: { totalCount: 1 },
			labels: {
				nodes: [
					{ name: 'bug', issues: { totalCount: 2 } },
					{ name: 'wontfix', issues: { totalCount: 0 } },
				],
			},
		};

		expect(query).toContain('openIssues: issues(states: OPEN) { totalCount }');
		expect(repoOf(node).issues).toEqual({ enabled: true, open: 3, pulls: 1, labels: [{ name: 'bug', open: 2 }] });
		expect(repoOf({ nameWithOwner: 'me/shiny' }).issues).toBeUndefined();
	});

	test("are counted by kind from the words of the tracker's own labels", () => {
		expect(issuesOf(SODIUM)).toEqual({ open: 168, pulls: 16, bug: 62, crash: 4, request: 59 });
		expect(issuesOf({ ...SODIUM, enabled: false })).toBeUndefined();
	});

	test('of one kind count the most used label, not the sum, as one issue often carries two', () => {
		const labels = [
			{ name: 'bug', open: 10 },
			{ name: 'confirmed bug', open: 4 },
			{ name: 'kind/feature-request', open: 3 },
			{ name: 'debug-info', open: 7 },
		];

		expect(issuesOf({ enabled: true, open: 20, pulls: 0, labels })).toEqual({
			open: 20,
			pulls: 0,
			bug: 10,
			request: 3,
		});
	});

	test('are held with the stars until the counts are due again', () => {
		const record = { stars: 9, issues: { open: 9 }, releases: [] };

		holdCounts(record, { stars: 1, issues: { open: 1 } }, '2026-12-17T00:00:00Z', '2026-12-17T01:00:00Z', 86_400_000);

		expect(record.issues).toEqual({ open: 1 });
	});

	test('read on its page as at least so many of each kind, and nothing when nothing is labelled', () => {
		expect(trackerLine(issuesOf(SODIUM))).toBe(
			'labelled at least 62 bugs, 4 crashes, 59 requests; 16 open pull requests',
		);
		expect(trackerLine({ open: 3, pulls: 1, crash: 1 })).toBe('labelled at least 1 crash; 1 open pull request');
		expect(trackerLine({ open: 3, pulls: 0 })).toBeUndefined();
		expect(trackerLine(undefined)).toBeUndefined();
	});
});
