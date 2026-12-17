import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { INDEX_ISSUES, INDEX_REPOSITORY, MOD_FAULTS, crashOf } from 'ender-launcher/indexIssues';

import { DATA, readJson, writeJson } from './crawl';
import { githubApi } from './interest';

export const CRASHES = 'crashes.json';

/** How many players must report a mod, or two mods together, before its page says so. */
export const SHOWN_FROM = 3;

/** How old a GitHub account must be for its report to count, so a handful of new accounts cannot mark a mod. */
export const ACCOUNT_DAYS = 30;

/** The label on the issue that keeps each mod's, or pair's, reports in one place, apart from the players' own. */
export const TRACKING = 'crash-tracking';

const DAY = 86_400_000;

/**
 * A player as the counts keep them: not their login, which the issue they filed shows already, but a hash of it, so
 * the published counts say how many and nothing more.
 */
export const reporterOf = login =>
	createHash('sha256').update(`ender-index crash ${login.toLowerCase()}`).digest('hex').slice(0, 16);

/** Whether an issue on the index is a crash report ender filed: by its title, as GitHub drops its labels. */
export const isCrashReport = issue => !issue.pull_request && issue.title === INDEX_ISSUES.crash.title;

/** The key two mods reported crashing together are kept under, the same whichever was named first. */
export const pairOf = (a, b) => [a, b].sort().join(' + ');

const add = (list = [], who) => (list.includes(who) ? list : [...list, who].sort());

/**
 * Counts one crash report into `crashes`, once per player per mod, per build and per pair. Answers the counts and the
 * reply for its player.
 */
export const recordCrash = ({ body, login, accountCreated, now = Date.now(), crashes = { mods: {}, pairs: {} } }) => {
	const report = crashOf(body);

	if (!report) {
		return {
			counted: false,
			crashes,
			say: 'This is not a crash report ender can read: it is filed by "ender crash --share", which writes its rule, mods and game.',
		};
	}

	if (!MOD_FAULTS.has(report.rule)) {
		return {
			counted: false,
			crashes,
			say: `Thanks for reporting it. A crash ender found as ${report.rule} comes from how the game was set up, not from the mod's own code, so it is not counted against the mod; "ender crash" names the fix.`,
		};
	}

	if (!accountCreated || now - Date.parse(accountCreated) < ACCOUNT_DAYS * DAY) {
		return {
			counted: false,
			crashes,
			say: `Thanks for reporting it. Reports from GitHub accounts under ${ACCOUNT_DAYS} days old are not counted, so a few new accounts cannot mark a mod.`,
		};
	}

	const who = reporterOf(login);
	const mods = { ...crashes.mods };
	const pairs = { ...crashes.pairs };

	for (const { key, version } of report.mods) {
		const kept = mods[key] ?? {};

		mods[key] = {
			...kept,
			players: add(kept.players, who),
			builds: { ...kept.builds, [version]: add(kept.builds?.[version], who) },
			rules: { ...kept.rules, [report.rule]: add(kept.rules?.[report.rule], who) },
		};
	}

	const keys = [...new Set(report.mods.map(mod => mod.key))];

	for (const [at, a] of keys.entries()) {
		for (const b of keys.slice(at + 1)) {
			const pair = pairOf(a, b);

			pairs[pair] = { ...pairs[pair], players: add(pairs[pair]?.players, who) };
		}
	}

	const counts = keys.map(key => `${key}: ${mods[key].players.length}`).join(', ');

	return {
		counted: true,
		crashes: { mods, pairs },
		say: `Counted, once per player: ${counts}. A mod's page says players report it crashing once ${SHOWN_FROM} have; thanks for telling the index.`,
	};
};

const players = count => (count === 1 ? '1 ender player' : `${count} ender players`);

/** The marker a tracking issue carries, so a run finds the one it opened before. */
export const trackingMarker = subject => `<!-- ender-index crash tracking ${subject} -->`;

/** What the tracking issue for a mod, or a pair, says: its count by build and by what ender found. */
export const trackingIssue = (subject, kept) => {
	const together = subject.includes(' + ');
	const lines = [
		`${players(kept.players.length)} reported ${together ? `crashing with ${subject.replace(' + ', ' and ')} together` : `crashing with ${subject}`}, each counted once.`,
		...(kept.builds
			? [
					'',
					'| Build | Players |',
					'| --- | --- |',
					...Object.entries(kept.builds).map(([build, who]) => `| ${build} | ${who.length} |`),
				]
			: []),
		...(kept.rules
			? [
					'',
					'| What ender found | Players |',
					'| --- | --- |',
					...Object.entries(kept.rules).map(([rule, who]) => `| ${rule} | ${who.length} |`),
				]
			: []),
		'',
		"These come from players' `ender crash --share`, and are informal: what a mod declares stays the index's word on what it clashes with. Discuss it here; closing this issue settles it, and its page stops saying so.",
		'',
		trackingMarker(subject),
	];

	return {
		title: together
			? `Reported crashing together: ${subject.replace(' + ', ' and ')}`
			: `Reported crashing: ${subject}`,
		body: lines.join('\n'),
	};
};

/**
 * Opens, or brings up to date, the tracking issue of each mod and pair reported by SHOWN_FROM players or more, and
 * learns which were closed. Answers where each is, by subject.
 */
export const track = async ({ api, crashes, tracked = {} }) => {
	const issues = { ...tracked };

	for (const [subject, kept] of [...Object.entries(crashes.mods), ...Object.entries(crashes.pairs)]) {
		if (kept.players.length < SHOWN_FROM) continue;

		const known = issues[subject];

		if (known?.closed) continue;

		const { title, body } = trackingIssue(subject, kept);

		if (known) {
			const live = await api('GET', `/repos/${INDEX_REPOSITORY}/issues/${known.number}`);

			if (live.state === 'closed') {
				issues[subject] = { ...known, closed: live.closed_at.slice(0, 10) };

				continue;
			}

			if (known.count !== kept.players.length) {
				await api('PATCH', `/repos/${INDEX_REPOSITORY}/issues/${known.number}`, { body });
				issues[subject] = { ...known, count: kept.players.length };
			}

			continue;
		}

		const opened = await api('POST', `/repos/${INDEX_REPOSITORY}/issues`, { title, body, labels: [TRACKING] });

		issues[subject] = { number: opened.number, url: opened.html_url, count: kept.players.length };
	}

	return issues;
};

/**
 * Counts every open crash report on the index, reads each new reporter's account age, and answers the counts and the
 * reply to each report.
 */
export const processCrashes = async ({ api, crashes = { mods: {}, pairs: {} }, now = Date.now() }) => {
	const reports = [];

	for (let page = 1; ; ++page) {
		const issues = await api('GET', `/repos/${INDEX_REPOSITORY}/issues?state=open&per_page=100&page=${page}`);

		reports.push(...issues.filter(isCrashReport));

		if (issues.length < 100) break;
	}

	let counted = crashes;
	const replies = [];

	for (const issue of reports.sort((a, b) => a.number - b.number)) {
		const { created_at: accountCreated } = await api('GET', `/users/${encodeURIComponent(issue.user.login)}`);
		const result = recordCrash({ body: issue.body, login: issue.user.login, accountCreated, now, crashes: counted });

		counted = result.crashes;
		replies.push({ number: issue.number, counted: result.counted, say: result.say });
	}

	return { crashes: counted, replies };
};

/** `count` counts the open reports and keeps the tracking issues; `reply` answers and closes each report. */
if (import.meta.main) {
	const path = join(DATA, CRASHES);
	const api = githubApi(process.env.GH_TOKEN);
	const kept = await readJson(path, { mods: {}, pairs: {}, tracking: {} });

	if (process.argv[2] === 'reply') {
		for (const { number, counted, say } of await Bun.file(process.env.CRASH_REPLIES).json()) {
			await api('POST', `/repos/${INDEX_REPOSITORY}/issues/${number}/comments`, { body: say });
			await api('PATCH', `/repos/${INDEX_REPOSITORY}/issues/${number}`, {
				state: 'closed',
				state_reason: counted ? 'completed' : 'not_planned',
			});
		}

		process.exit(0);
	}

	const { crashes, replies } = await processCrashes({ api, crashes: kept });
	const tracking = await track({ api, crashes, tracked: kept.tracking });

	await writeJson(path, { ...crashes, tracking });
	await Bun.write(process.env.CRASH_REPLIES, JSON.stringify(replies));
	console.log(`Read ${replies.length} crash reports; ${Object.keys(tracking).length} mods and pairs are tracked`);
}
