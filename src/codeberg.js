import { fetchSteady, limitedBy } from './fetch';
import { releaseOptsOut } from './optOut';
import { issueKindOf } from './record';

/** Codeberg runs Forgejo, whose API answers in nearly GitHub's shapes. */
const API = 'https://codeberg.org/api/v1';

const answer = async path => {
	const response = await fetchSteady(`${API}${path}`, { headers: { accept: 'application/json' } });

	if (response.status === 429) throw limitedBy('Codeberg', response);
	if (!response.ok)
		throw Object.assign(new Error(`Codeberg ${response.status} for ${path}`), { status: response.status });

	return response;
};

const get = async path => (await answer(path)).json();

export const repository = async fullName => {
	const repo = await get(`/repos/${fullName}`);

	return {
		full_name: repo.full_name,
		description: repo.description || undefined,
		stargazers_count: repo.stars_count,
		archived: repo.archived,
		created_at: repo.created_at,
		pushed_at: repo.updated_at,
		topics: repo.topics ?? [],
		// A repository whose tracker is elsewhere still answers has_issues, with nothing counted here
		issues: {
			enabled: Boolean(repo.has_issues) && !repo.external_tracker,
			open: repo.open_issues_count,
			pulls: repo.has_pull_requests ? repo.open_pr_counter : 0,
		},
	};
};

/** Forgejo's most labels on a page. */
const LABEL_PAGE = 50;

/**
 * A repository's labels that name a kind of issue, each with its open issues. Forgejo's labels carry no counts, so
 * each is counted by a search for it; a search for a label the repository lacks answers every issue instead, so only
 * labels read off its own list are searched, and none with a comma, which the search reads as two.
 */
export const issueLabels = async fullName => {
	const labels = [];

	for (let page = 1, last; !last || last.length === LABEL_PAGE; ++page) {
		last = await get(`/repos/${fullName}/labels?limit=${LABEL_PAGE}&page=${page}`);
		labels.push(...last);
	}

	return Promise.all(
		labels
			.filter(label => issueKindOf(label.name) && !label.name.includes(','))
			.map(async label => {
				const search = new URLSearchParams({ state: 'open', type: 'issues', labels: label.name, limit: '1' });
				const found = await answer(`/repos/${fullName}/issues?${search}`);

				return { name: label.name, open: Number(found.headers.get('x-total-count') ?? 0) };
			}),
	);
};

/** A repository with releases switched off answers 404 for them, which is a repository with no releases. */
const releaseList = async (fullName, page) => {
	try {
		return await get(`/repos/${fullName}/releases?limit=30${page > 1 ? `&page=${page}` : ''}`);
	} catch (error) {
		if (error.status === 404) return [];

		throw error;
	}
};

const README = /^readme(\.(md|markdown|txt|rst|org))?$/i;

/** The readme at the root of a repository, as Forgejo shows one, or null when there is none. */
export const readme = async fullName => {
	try {
		return (
			(await get(`/repos/${fullName}/contents`)).find(file => file.type === 'file' && README.test(file.name))?.path ??
			null
		);
	} catch (error) {
		if (error.status === 404) return null;

		throw error;
	}
};

export const releases = async (fullName, page = 1) =>
	(await releaseList(fullName, page)).map(release => ({
		tag_name: release.tag_name,
		published_at: release.published_at,
		prerelease: release.prerelease,
		body: release.body,
		opted_out: releaseOptsOut(release.body),
		draft: release.draft,
		assets: (release.assets ?? []).map(({ id, name, size, browser_download_url, download_count }) => ({
			id,
			name,
			size,
			browser_download_url,
			download_count,
		})),
	}));

/** Repositories carrying a topic, for discovery. */
export const withTopic = async topic => {
	const { data = [] } = await get(`/repos/search?${new URLSearchParams({ q: topic, topic: 'true', limit: '50' })}`);

	return data.map(repo => repo.full_name);
};

/** A repository's open issues as its page counts them, its labels read only when it keeps issues of its own. */
export const issues = async (fullName, repo) =>
	repo.issues?.enabled ? { ...repo.issues, labels: await issueLabels(fullName) } : repo.issues;
