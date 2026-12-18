import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { issueBody } from 'ender-launcher/indexIssues';

import { SHOWN_FROM, pairOf, processCrashes, recordCrash, reporterOf, track, trackingIssue } from '../src/crashes';
import { SHOWN_FROM as PAGE_SHOWS_FROM, reportedCrashes } from '../client/crashesReported';

const OLD = '2020-01-01T00:00:00Z';
const NOW = Date.parse('2026-12-17T00:00:00Z');
const report = (mods, rule = 'mixin') =>
	issueBody('crash', {
		Rule: rule,
		Mods: mods.map(([key, version]) => `${key} ${version}`).join('\n'),
		Game: 'Minecraft 26.3, fabric 0.17.0, ender 0.4.9',
	});

describe('counting crash reports', () => {
	test('counts each player once per mod, build and pair, and publishes no login', () => {
		let crashes = { mods: {}, pairs: {} };

		for (const login of ['ann', 'bo', 'ann']) {
			({ crashes } = recordCrash({
				body: report([
					['github:me/shiny', '2.0'],
					['modrinth:sodium', '0.6.1'],
				]),
				login,
				accountCreated: OLD,
				now: NOW,
				crashes,
			}));
		}

		expect(crashes.mods['github:me/shiny'].players).toHaveLength(2);
		expect(crashes.mods['github:me/shiny'].builds['2.0']).toHaveLength(2);
		expect(crashes.mods['github:me/shiny'].rules.mixin).toHaveLength(2);
		expect(crashes.pairs[pairOf('modrinth:sodium', 'github:me/shiny')].players).toHaveLength(2);
		expect(JSON.stringify(crashes)).not.toContain('ann');
		expect(crashes.mods['github:me/shiny'].players).toContain(reporterOf('Ann'));
	});

	test("counts no report from a new account, none that ender did not write, and none that is not the mod's own fault", () => {
		const young = recordCrash({
			body: report([['github:me/shiny', '2.0']]),
			login: 'fresh',
			accountCreated: '2026-12-10T00:00:00Z',
			now: NOW,
		});

		expect(young.counted).toBe(false);
		expect(young.say).toContain('30 days');
		expect(recordCrash({ body: '### Mod\n\ngithub:me/shiny\n', login: 'ann', accountCreated: OLD }).counted).toBe(
			false,
		);
		expect(
			recordCrash({
				body: report([['github:me/shiny', '2.0']], 'wrong-loader'),
				login: 'ann',
				accountCreated: OLD,
				now: NOW,
			}),
		).toMatchObject({
			counted: false,
			crashes: { mods: {}, pairs: {} },
			say: expect.stringContaining('not counted against the mod'),
		});
	});
});

describe('tracking what enough players reported', () => {
	const fakeApi = issues => {
		const calls = [];
		const api = async (method, path, body) => {
			calls.push([method, path, body]);

			if (method === 'POST' && path.endsWith('/issues'))
				return { number: 40 + calls.length, html_url: `https://x/${calls.length}` };
			if (method === 'GET' && path.startsWith('/users/')) return { created_at: OLD };
			if (method === 'GET' && path.includes('/issues?')) return issues;
			if (method === 'GET') return { state: 'open' };

			return {};
		};

		return { api, calls };
	};

	test(`opens a tracking issue only once ${SHOWN_FROM} players reported a mod or pair, and updates it as the count grows`, async () => {
		const players = count => Array.from({ length: count }, (_, at) => `p${at}`);
		const crashes = {
			mods: { 'github:me/shiny': { players: players(3), builds: { '2.0': players(3) }, rules: { mixin: players(3) } } },
			pairs: { [pairOf('github:me/shiny', 'modrinth:sodium')]: { players: players(2) } },
		};
		const { api, calls } = fakeApi([]);
		const tracked = await track({ api, crashes });

		expect(Object.keys(tracked)).toEqual(['github:me/shiny']);
		expect(calls.filter(([method]) => method === 'POST')).toHaveLength(1);
		expect(calls[0][2].labels).toEqual(['crash-tracking']);
		expect(calls[0][2].body).toContain('3 ender players reported crashing with github:me/shiny');
		expect(calls[0][2].body).toContain('informal');

		crashes.mods['github:me/shiny'].players.push('p9');

		const again = fakeApi([]);

		await track({ api: again.api, crashes, tracked });

		expect(again.calls.map(([method]) => method)).toEqual(['GET', 'PATCH']);
	});

	test('leaves a tracking issue its readers closed closed, and reads every open report', async () => {
		const subject = 'github:me/shiny';
		const kept = { players: ['a', 'b', 'c', 'd'] };
		const closing = async method => (method === 'GET' ? { state: 'closed', closed_at: '2026-12-01T00:00:00Z' } : {});

		expect(
			await track({
				api: closing,
				crashes: { mods: { [subject]: kept }, pairs: {} },
				tracked: { [subject]: { number: 3, count: 3 } },
			}),
		).toEqual({ [subject]: { number: 3, count: 3, closed: '2026-12-01' } });
		expect(trackingIssue(pairOf('a:x', 'b:y'), { players: ['a', 'b', 'c'] }).title).toBe(
			'Reported crashing together: a:x and b:y',
		);

		const issue = n => ({
			number: n,
			title: 'My game crashed with this mod',
			body: report([['github:me/shiny', '2.0']]),
			user: { login: `p${n}` },
		});
		const { api } = fakeApi([issue(2), issue(1), { number: 3, title: 'List a mod', body: '', user: { login: 'x' } }]);
		const { crashes, replies } = await processCrashes({ api, now: NOW });

		expect(replies.map(reply => reply.number)).toEqual([1, 2]);
		expect(crashes.mods['github:me/shiny'].players).toHaveLength(2);
	});
});

describe("a mod's page", () => {
	let restore;

	beforeAll(async () => {
		const { browser } = await import('./dom');

		restore = browser();
	});

	afterAll(() => restore?.());

	test('names what enough players reported, alone and beside another mod, and nothing closed or under the count', async () => {
		const { reportedCrashes } = await import('../client/crashesReported');
		const three = { players: ['a', 'b', 'c'] };
		const crashes = {
			mods: { 'github:me/shiny': three, 'github:me/quiet': { players: ['a'] } },
			pairs: {
				[pairOf('github:me/shiny', 'modrinth:sodium')]: three,
				[pairOf('github:me/shiny', 'modrinth:lithium')]: three,
			},
			tracking: {
				'github:me/shiny': { url: 'https://x/1' },
				[pairOf('github:me/shiny', 'modrinth:sodium')]: { url: 'https://x/2' },
				[pairOf('github:me/shiny', 'modrinth:lithium')]: { url: 'https://x/3', closed: '2026-12-01' },
				'github:me/quiet': { url: 'https://x/4' },
			},
		};

		expect(reportedCrashes(crashes, 'github:me/shiny')).toEqual({
			alone: { players: 3, url: 'https://x/1' },
			together: [{ other: 'modrinth:sodium', players: 3, url: 'https://x/2' }],
		});
		expect(reportedCrashes(crashes, 'github:me/quiet')).toBeUndefined();
		expect(reportedCrashes({}, 'github:me/shiny')).toBeUndefined();
	});
});

test("a mod's page tells of crashes from as many players as open its tracking issue, and not from fewer", () => {
	const reported = players => ({
		mods: { 'github:me/shiny': { players: Array.from({ length: players }, (_, at) => `p${at}`) } },
		tracking: { 'github:me/shiny': { url: 'https://github.com/fatlard1993/ender-index/issues/1' } },
	});

	expect(PAGE_SHOWS_FROM).toBe(SHOWN_FROM);
	expect(reportedCrashes(reported(SHOWN_FROM), 'github:me/shiny')?.alone.players).toBe(SHOWN_FROM);
	expect(reportedCrashes(reported(SHOWN_FROM - 1), 'github:me/shiny')).toBeUndefined();
});
