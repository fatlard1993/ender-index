const count = number => number.toLocaleString('en-US');

const KINDS = [
	['bug', 'bug', 'bugs'],
	['crash', 'crash', 'crashes'],
	['request', 'request', 'requests'],
];

/**
 * What a mod's own issue tracker holds open, by the kinds its labels name, as one line; undefined for a tracker with
 * nothing labelled and no pull requests. Counted by its most used label of each kind, so each is at least that many.
 */
export const trackerLine = issues => {
	if (!issues) return undefined;

	const kinds = KINDS.filter(([kind]) => issues[kind] > 0).map(
		([kind, one, many]) => `${count(issues[kind])} ${issues[kind] === 1 ? one : many}`,
	);
	const pulls =
		issues.pulls > 0 ? `${count(issues.pulls)} open pull request${issues.pulls === 1 ? '' : 's'}` : undefined;

	if (kinds.length === 0 && !pulls) return undefined;

	return [kinds.length > 0 ? `labelled at least ${kinds.join(', ')}` : undefined, pulls].filter(Boolean).join('; ');
};

const TRACKERS = { github: 'https://github.com', codeberg: 'https://codeberg.org' };

/** Where a mod's issues are read, on the host it is kept on; undefined on a host whose issues are not counted. */
export const issuesUrl = record => {
	const site = TRACKERS[record.host ?? 'github'];

	return site && `${site}/${record.repo}/issues`;
};
