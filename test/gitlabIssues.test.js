import { afterEach, describe, expect, test } from 'bun:test';

import { trackerLine } from '../client/tracker';
import { issues } from '../src/gitlab';
import { issuesOf } from '../src/record';

const original = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = original;
});

/**
 * GitLab as it answers: issue statistics, a merge request total in a header, and labels a page at a time with their
 * counts, which it answers only with a token. `withheld` lists what it refuses, by the last part of its path.
 */
const gitlab = ({ opened = 12, merges = 2, labels = [], withheld = [] }) => {
	const asked = [];

	globalThis.fetch = async address => {
		const url = new URL(address);
		const part = url.pathname.split('/').at(-1);

		asked.push(part);

		if (!url.pathname.startsWith('/api/v4/projects/g%2Fs%2Fmod/')) return new Response('', { status: 404 });
		if (withheld.includes(part)) return new Response('{}', { status: part === 'labels' ? 401 : 403 });
		if (part === 'issues_statistics') return Response.json({ statistics: { counts: { all: 40, closed: 28, opened } } });
		if (part === 'merge_requests') return Response.json([], { headers: { 'x-total': String(merges) } });
		if (part === 'labels') {
			const page = Number(url.searchParams.get('page'));

			return Response.json(labels.slice((page - 1) * 100, page * 100));
		}

		return new Response('', { status: 404 });
	};

	return asked;
};

describe("a GitLab mod's issues", () => {
	test('are its open issues and merge requests, and each kind by its labels own counts, over every page of them', async () => {
		const filler = Array.from({ length: 99 }, (_, at) => ({ name: `area::${at}`, open_issues_count: 30 }));

		gitlab({
			labels: [
				{ name: 'type::bug', open_issues_count: 5 },
				...filler,
				{ name: 'Feature request', open_issues_count: 4 },
				{ name: 'crash', open_issues_count: 1 },
			],
		});

		expect(issuesOf(await issues('g/s/mod'))).toEqual({ open: 12, pulls: 2, bug: 5, request: 4, crash: 1 });
	});

	test('are its open issues and merge requests alone when GitLab lists no labels, as to a request without a token', async () => {
		gitlab({ withheld: ['labels'] });

		expect(issuesOf(await issues('g/s/mod'))).toEqual({ open: 12, pulls: 2 });
	});

	test('are not counted for a project whose issues are switched off, and count none of its merge requests switched off', async () => {
		gitlab({ withheld: ['issues_statistics'] });
		expect(issuesOf(await issues('g/s/mod'))).toBeUndefined();

		gitlab({ withheld: ['merge_requests'] });
		expect(issuesOf(await issues('g/s/mod'))).toEqual({ open: 12, pulls: 0 });
	});

	test('say merge requests, as GitLab calls them', () => {
		expect(trackerLine({ open: 3, pulls: 2 }, 'gitlab')).toBe('2 open merge requests');
		expect(trackerLine({ open: 3, pulls: 1 }, 'codeberg')).toBe('1 open pull request');
	});
});
