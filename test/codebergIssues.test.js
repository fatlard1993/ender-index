import { afterEach, describe, expect, test } from 'bun:test';

import { issueLabels, repository } from '../src/codeberg';
import { issuesOf } from '../src/record';
import { issuesUrl } from '../client/tracker';

const original = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = original;
});

/** Codeberg as it answers: a repository, its labels a page at a time, and an issue search's total in a header. */
const codeberg = ({ repo, labels, open }) => {
	const searched = [];

	globalThis.fetch = async address => {
		const url = new URL(address);

		if (url.pathname === '/api/v1/repos/me/mod') return Response.json(repo);
		if (url.pathname === '/api/v1/repos/me/mod/labels') {
			const page = Number(url.searchParams.get('page'));

			return Response.json(labels.slice((page - 1) * 50, page * 50).map(name => ({ name })));
		}
		if (url.pathname === '/api/v1/repos/me/mod/issues') {
			const label = url.searchParams.get('labels');

			searched.push(label);

			return Response.json([], { headers: { 'x-total-count': String(open[label] ?? 0) } });
		}

		return new Response('', { status: 404 });
	};

	return searched;
};

const REPO = {
	full_name: 'me/mod',
	stars_count: 3,
	has_issues: true,
	open_issues_count: 12,
	has_pull_requests: true,
	open_pr_counter: 2,
};

describe("a Codeberg mod's issues", () => {
	test('are its open issues and pull requests, and each kind by the most used label of it', async () => {
		const filler = Array.from({ length: 49 }, (_, index) => `Area: part ${index}`);
		const searched = codeberg({
			repo: REPO,
			labels: ['T: Bug', ...filler, 'Kind/Feature', 'bug, crash'],
			open: { 'T: Bug': 5, 'Kind/Feature': 4 },
		});
		const repo = await repository('me/mod');

		expect(repo.issues).toEqual({ enabled: true, open: 12, pulls: 2 });
		expect(issuesOf({ ...repo.issues, labels: await issueLabels('me/mod') })).toEqual({
			open: 12,
			pulls: 2,
			bug: 5,
			request: 4,
		});
		expect(searched.toSorted()).toEqual(['Kind/Feature', 'T: Bug']);
	});

	test('are not counted for a tracker kept elsewhere, or switched off', async () => {
		codeberg({ repo: { ...REPO, external_tracker: { external_tracker_url: 'https://x' } }, labels: [], open: {} });
		expect(issuesOf((await repository('me/mod')).issues)).toBeUndefined();

		codeberg({ repo: { ...REPO, has_issues: false }, labels: [], open: {} });
		expect(issuesOf((await repository('me/mod')).issues)).toBeUndefined();
	});

	test('link to its own tracker, and to none on a host whose issues are not counted', () => {
		expect(issuesUrl({ host: 'codeberg', repo: 'me/mod' })).toBe('https://codeberg.org/me/mod/issues');
		expect(issuesUrl({ repo: 'me/mod' })).toBe('https://github.com/me/mod/issues');
		expect(issuesUrl({ host: 'gitlab', repo: 'g/s/mod' })).toBe('https://gitlab.com/g/s/mod/-/issues');
	});
});
