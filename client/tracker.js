const count = number => number.toLocaleString('en-US');

const KINDS = [
	['bug', 'bug', 'bugs'],
	['crash', 'crash', 'crashes'],
	['request', 'request', 'requests'],
];

/**
 * What a mod's own issue tracker holds open, by the kinds its labels name, as one line; undefined for a tracker with
 * nothing labelled and no pull requests, which a GitLab project calls merge requests. Counted by its most used label of each kind, so each is at least that many.
 */
export const trackerLine = (issues, host = 'github') => {
	if (!issues) return undefined;

	const pull = host === 'gitlab' ? 'merge request' : 'pull request';

	const kinds = KINDS.filter(([kind]) => issues[kind] > 0).map(
		([kind, one, many]) => `${count(issues[kind])} ${issues[kind] === 1 ? one : many}`,
	);
	const pulls = issues.pulls > 0 ? `${count(issues.pulls)} open ${pull}${issues.pulls === 1 ? '' : 's'}` : undefined;

	if (kinds.length === 0 && !pulls) return undefined;

	return [kinds.length > 0 ? `labelled at least ${kinds.join(', ')}` : undefined, pulls].filter(Boolean).join('; ');
};

const TRACKERS = {
	github: repo => `https://github.com/${repo}/issues`,
	codeberg: repo => `https://codeberg.org/${repo}/issues`,
	gitlab: repo => `https://gitlab.com/${repo}/-/issues`,
};

/** Where a mod's issues are read, on the host it is kept on. */
export const issuesUrl = record => TRACKERS[record.host ?? 'github']?.(record.repo);
