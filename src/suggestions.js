import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { INDEX_ISSUES, INDEX_REPOSITORY, suggestionOf } from 'ender-launcher/indexIssues';
import { ownerOf } from 'ender-launcher/rank';

import { tileOf } from '../client/pageData';

import { ACCOUNT_DAYS, pairOf } from './crashes';
import { DATA, readJson, writeJson } from './crawl';
import { githubApi } from './interest';

export const SUGGESTIONS = 'suggestions.json';

/** How many players must suggest two mods together before both pages say so. */
export const SHOWN_FROM = 3;

const DAY = 86_400_000;

/** A player as the counts keep them: a hash of their login, so the published counts say how many and nothing more. */
export const suggesterOf = login =>
	createHash('sha256').update(`ender-index suggest ${login.toLowerCase()}`).digest('hex').slice(0, 16);

/** Whether an issue on the index is a suggestion ender filed: by its title, as GitHub drops its labels. */
export const isSuggestion = issue => !issue.pull_request && issue.title === INDEX_ISSUES.suggest.title;

const add = (list = [], who) => (list.includes(who) ? list : [...list, who].sort());

/**
 * Counts one suggestion into `pairs`, each pair of its mods once per player, keeping the most hours any player who
 * suggested it had played. Answers the counts and the reply for its player.
 */
export const recordSuggestion = ({ body, login, accountCreated, now = Date.now(), pairs = {} }) => {
	const suggestion = suggestionOf(body);

	if (!suggestion) {
		return {
			counted: false,
			pairs,
			say: 'This is not a suggestion ender can read: it is filed by "ender suggest", which writes two or more mods and the hours played.',
		};
	}

	if (!accountCreated || now - Date.parse(accountCreated) < ACCOUNT_DAYS * DAY) {
		return {
			counted: false,
			pairs,
			say: `Thanks for suggesting them. Suggestions from GitHub accounts under ${ACCOUNT_DAYS} days old are not counted, so a few new accounts cannot pair mods.`,
		};
	}

	const who = suggesterOf(login);
	const counted = { ...pairs };

	for (const [at, a] of suggestion.mods.entries()) {
		for (const b of suggestion.mods.slice(at + 1)) {
			const pair = pairOf(a, b);
			const kept = counted[pair] ?? {};

			counted[pair] = { players: add(kept.players, who), hours: Math.max(kept.hours ?? 0, suggestion.hours) };
		}
	}

	return {
		counted: true,
		pairs: counted,
		say: `Counted, once per player. Two mods show on each other's pages as ones ender players run together once ${SHOWN_FROM} players have suggested them, and stop once either mod's author declares it; thanks for telling the index.`,
	};
};

/**
 * The pairs mod pages show: suggested by SHOWN_FROM players or more, both mods listed and not archived, and not yet
 * affiliated, by one owner or by either declaring it suggests or needs the other. Each by its mods' keys as the
 * listing spells them and each mod's tile, so a page shows them without the listing, with how many players and the most
 * hours behind it.
 */
export const shownPairs = (pairs, listing) => {
	const byKey = new Map(
		listing
			.filter(entry => !entry.archived)
			.map(entry => [`${entry.host ?? 'github'}:${entry.repo}`.toLowerCase(), entry]),
	);
	const keyOf = entry => `${entry.host ?? 'github'}:${entry.repo}`;
	const names = (one, other) =>
		[...(one.suggests ?? []), ...(one.needs ?? [])].some(key => key.toLowerCase() === keyOf(other).toLowerCase());

	return Object.entries(pairs)
		.filter(([, kept]) => kept.players.length >= SHOWN_FROM)
		.map(([pair, kept]) => [pair.split(' + ').map(key => byKey.get(key.toLowerCase())), kept])
		.filter(([[a, b]]) => a && b && ownerOf(a) !== ownerOf(b) && !names(a, b) && !names(b, a))
		.map(([[a, b], kept]) => ({
			mods: [keyOf(a), keyOf(b)],
			tiles: [tileOf(a), tileOf(b)],
			players: kept.players.length,
			hours: kept.hours,
		}));
};

/** Counts every open suggestion on the index, reading each suggester's account age; answers the counts and the replies. */
export const processSuggestions = async ({ api, pairs = {}, now = Date.now() }) => {
	const filed = [];

	for (let page = 1; ; ++page) {
		const issues = await api('GET', `/repos/${INDEX_REPOSITORY}/issues?state=open&per_page=100&page=${page}`);

		filed.push(...issues.filter(isSuggestion));

		if (issues.length < 100) break;
	}

	let counted = pairs;
	const replies = [];

	for (const issue of filed.sort((a, b) => a.number - b.number)) {
		const { created_at: accountCreated } = await api('GET', `/users/${encodeURIComponent(issue.user.login)}`);
		const result = recordSuggestion({ body: issue.body, login: issue.user.login, accountCreated, now, pairs: counted });

		counted = result.pairs;
		replies.push({ number: issue.number, counted: result.counted, say: result.say });
	}

	return { pairs: counted, replies };
};

/** `count` counts the open suggestions and works out the pairs shown; `reply` answers and closes each suggestion. */
if (import.meta.main) {
	const path = join(DATA, SUGGESTIONS);
	const api = githubApi(process.env.GH_TOKEN);
	const kept = await readJson(path, { pairs: {} });

	if (process.argv[2] === 'reply') {
		for (const { number, counted, say } of await Bun.file(process.env.SUGGEST_REPLIES).json()) {
			await api('POST', `/repos/${INDEX_REPOSITORY}/issues/${number}/comments`, { body: say });
			await api('PATCH', `/repos/${INDEX_REPOSITORY}/issues/${number}`, {
				state: 'closed',
				state_reason: counted ? 'completed' : 'not_planned',
			});
		}

		process.exit(0);
	}

	const { pairs, replies } = await processSuggestions({ api, pairs: kept.pairs });
	const shown = shownPairs(pairs, await readJson(join(DATA, 'search.json'), []));

	await writeJson(path, { pairs, shown });
	await Bun.write(process.env.SUGGEST_REPLIES, JSON.stringify(replies));
	console.log(`Read ${replies.length} suggestions; ${shown.length} pairs are shown`);
}
