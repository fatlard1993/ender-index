import { basename } from 'node:path';

import { fetchSteady, limitedBy } from './fetch';
import { releaseOptsOut } from './optOut';

const API = 'https://gitlab.com/api/v4';

/** A token raises GitLab's limit from its hourly anonymous allowance; without one the crawl waits that out. */
export const requestHeaders = () => ({
	accept: 'application/json',
	...(process.env.GITLAB_TOKEN ? { 'private-token': process.env.GITLAB_TOKEN } : {}),
});

const answer = async path => {
	const response = await fetchSteady(`${API}${path}`, { headers: requestHeaders() });

	if (response.status === 429) throw limitedBy('GitLab', response);
	if (!response.ok)
		throw Object.assign(new Error(`GitLab ${response.status} for ${path}`), { status: response.status });

	return response;
};

const get = async path => (await answer(path)).json();

const project = fullName => `/projects/${encodeURIComponent(fullName)}`;

/** GitLab names a project's readme by its page, `.../-/blob/<ref>/<path>`; the path is what a page fetches. */
export const readmePath = url => (url ? decodeURIComponent(url.replace(/^.*?\/-\/blob\/[^/]+\//, '')) : null);

export const repository = async fullName => {
	const repo = await get(`${project(fullName)}?license=true`);

	return {
		full_name: repo.path_with_namespace,
		description: repo.description || undefined,
		stargazers_count: repo.star_count,
		archived: Boolean(repo.archived),
		license: repo.license && { spdx_id: repo.license.key },
		created_at: repo.created_at,
		pushed_at: repo.last_activity_at,
		readme: readmePath(repo.readme_url),
		topics: repo.topics ?? repo.tag_list ?? [],
	};
};

/**
 * GitLab release assets are links, named for display rather than by file, and they may point
 * anywhere. The file name a crawl filters on is the last segment of where the link leads. A link to a
 * CI job's artifact under `artifacts/file/` leads to GitLab's page about the file; `artifacts/raw/`
 * is the file.
 */
export const assetOf = link => {
	const url = (link.direct_asset_url ?? link.url).replace(/(\/-\/jobs\/\d+\/artifacts)\/file\//, '$1/raw/');

	return { id: link.id, name: decodeURIComponent(basename(new URL(url).pathname)), browser_download_url: url };
};

/** A project with releases switched off answers 403 for them, which is a project with no releases. */
const releaseList = async (fullName, page) => {
	try {
		return await get(`${project(fullName)}/releases?per_page=30${page > 1 ? `&page=${page}` : ''}`);
	} catch (error) {
		if (error.status === 403) return [];

		throw error;
	}
};

export const releases = async (fullName, page = 1) =>
	(await releaseList(fullName, page)).map(release => ({
		tag_name: release.tag_name,
		published_at: release.released_at,
		prerelease: Boolean(release.upcoming_release),
		body: release.description,
		opted_out: releaseOptsOut(release.description),
		draft: false,
		assets: (release.assets?.links ?? []).map(assetOf),
	}));

export const withTopic = async topic =>
	(await get(`/projects?${new URLSearchParams({ topic, per_page: '100', order_by: 'star_count' })}`)).map(
		repo => repo.path_with_namespace,
	);

/** GitLab's most labels on a page. */
const LABEL_PAGE = 100;

/** An answer GitLab gives for what a project keeps switched off, or keeps from a request without a token. */
const withheld = error => [401, 403, 404].includes(error.status);

const orNone = (asked, none) =>
	asked.catch(error => {
		if (withheld(error)) return none;

		throw error;
	});

/**
 * A project's open issues as its page counts them: its open issues and merge requests, and its labels each with its
 * open issues, which each label carries, so none is searched for. GitLab lists labels only to a request with a token,
 * as the crawl's is; without one the kinds are left uncounted. Not enabled for a project whose issues are switched off.
 */
export const issues = async fullName => {
	const statistics = await orNone(get(`${project(fullName)}/issues_statistics`), undefined);

	if (!statistics) return { enabled: false };

	const merges = await orNone(answer(`${project(fullName)}/merge_requests?state=opened&per_page=1`), undefined);
	const labels = [];

	for (let page = 1, last; !last || last.length === LABEL_PAGE; ++page) {
		last = await orNone(
			get(
				`${project(fullName)}/labels?${new URLSearchParams({ with_counts: 'true', per_page: String(LABEL_PAGE), page: String(page) })}`,
			),
			[],
		);
		labels.push(...last);
	}

	return {
		enabled: true,
		open: statistics.statistics.counts.opened,
		pulls: Number(merges?.headers.get('x-total') ?? 0),
		labels: labels.map(label => ({ name: label.name, open: label.open_issues_count ?? 0 })),
	};
};
