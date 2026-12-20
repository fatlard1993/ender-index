import { describe, expect, test } from 'bun:test';

import {
	MANIFESTS,
	RESULT_CAP,
	NAMED_PACKS,
	PACK_FILES,
	enderOwners,
	findGists,
	namedSweep,
	packSlices,
	packsFrom,
	searchNamedPacks,
	searchSlices,
	searchTopics,
	sliceQuery,
	startingSlices,
	withCurseForgeFiles,
} from '../src/discover';
import { RateLimited } from '../src/fetch';
import { releasedByPacks } from '../src/packs';

const manifest = MANIFESTS[0];

/** A code search over files of these sizes, each in its own repository, answering a page of 100 at a time. */
const searchOver = sizes => {
	const asked = [];
	const search = async (query, page) => {
		asked.push(`${query} p${page}`);

		const [, from, to] = query.match(/size:(?:>=)?(\d+)(?:\.\.(\d+))?$/);
		const open = query.includes('>=');
		const matching = sizes
			.map((size, at) => ({ size, at }))
			.filter(({ size }) => size >= Number(from) && (open || size <= Number(to ?? from)));
		const items = matching
			.slice(0, RESULT_CAP)
			.slice((page - 1) * 100, page * 100)
			.map(({ at }) => ({ path: 'src/main/resources/fabric.mod.json', repository: { full_name: `o/r${at}` } }));

		return { total_count: matching.length, items };
	};

	return { search, asked };
};

const run = (state, search, deadline = Date.now() + 60_000) =>
	searchSlices({ state, search, deadline, sleep: async () => {}, log: () => {} });

describe('the code search for pack files', () => {
	test('finds every pack at a root past what one query answers, in size bands, and none in a folder', async () => {
		const sizes = Array.from({ length: 2600 }, (_, at) => 100 + (at % 500));
		const { search } = searchOver(sizes);
		const nested = async (query, page) => {
			const answer = await search(query, page);

			return {
				...answer,
				items: answer.items.map((item, at) => ({ ...item, path: at % 2 ? 'pack.toml' : 'Packwiz/pack.toml' })),
			};
		};
		const { found } = await searchSlices({
			state: { next: 0, slices: packSlices().filter(({ manifest }) => manifest === PACK_FILES[1]) },
			search: nested,
			deadline: Date.now() + 60_000,
			pick: packsFrom,
			sleep: async () => {},
			log: () => {},
		});

		expect(found.size).toBe(1300);
		expect(PACK_FILES.every(query => query.endsWith(' path:/'))).toBe(true);
	});
});

describe('the code search for mod metadata', () => {
	test('asks each band by its file sizes, the last with no upper end', () => {
		expect(sliceQuery({ manifest, from: 500, to: 999 })).toBe(`${manifest} size:500..999`);
		expect(sliceQuery({ manifest, from: 7, to: 7 })).toBe(`${manifest} size:7`);
		expect(sliceQuery({ manifest, from: 2500, to: null })).toBe(`${manifest} size:>=2500`);
		expect(startingSlices().slices).toHaveLength(MANIFESTS.length * 5);
	});

	test('splits a band matching more than code search answers, until every file is found', async () => {
		const sizes = Array.from({ length: 2500 }, (_, at) => 500 + (at % 500));
		const { search } = searchOver(sizes);
		const { found, state } = await run({ next: 0, slices: [{ manifest, from: 500, to: 999 }] }, search);

		expect(found.size).toBe(2500);
		expect(state.slices.length).toBeGreaterThan(2);
		expect(state.slices.every(({ from, to }) => to >= from)).toBe(true);
		expect(state.slices.map(({ from }) => from)).toEqual(
			state.slices.map(({ from }) => from).toSorted((a, b) => a - b),
		);
	});

	test('splits a band with no upper end at twice its start', async () => {
		const { search } = searchOver(Array.from({ length: 1500 }, (_, at) => 2500 + at * 3));
		const { found, state } = await run({ next: 0, slices: [{ manifest, from: 2500, to: null }] }, search);

		expect(found.size).toBe(1500);
		expect(state.slices[0]).toEqual({ manifest, from: 2500, to: 4999 });
		expect(state.slices.at(-1).to).toBeNull();
	});

	test('stops at its deadline, and the next night starts at the band it reached', async () => {
		const { search, asked } = searchOver([10, 600, 1200]);
		let now = 0;
		const state = {
			next: 1,
			slices: [
				{ manifest, from: 0, to: 499 },
				{ manifest, from: 500, to: 999 },
				{ manifest, from: 1000, to: null },
			],
		};
		const timed = async (query, page) => {
			now += 1;

			return search(query, page);
		};
		const realNow = Date.now;

		Date.now = () => now;

		try {
			const result = await run(state, timed, 2);

			expect(asked).toEqual([`${manifest} size:500..999 p1`, `${manifest} size:>=1000 p1`]);
			expect(result.state.next).toBe(0);
		} finally {
			Date.now = realNow;
		}
	});

	test('goes round the bands once at most', async () => {
		const { search, asked } = searchOver([10, 600]);

		await run(startingSlices(), search);

		expect(asked).toHaveLength(startingSlices().slices.length);
	});

	test('keeps what it found and where it was when the rate limit stops it', async () => {
		const { search } = searchOver([10, 600]);
		const limited = async (query, page) => {
			if (query.includes('500..999')) throw new RateLimited('code search is spent', 0);

			return search(query, page);
		};
		const result = await run({ next: 0, slices: startingSlices().slices.slice(0, 3) }, limited);

		expect([...result.found]).toEqual(['o/r0']);
		expect(result.state.next).toBe(1);
	});
});

test('the repositories packs download release jars from, or name by spec, are each listed once', () => {
	const packs = [
		{
			formats: {
				packwiz: {
					mods: [
						{ file: 'a.jar', url: 'https://github.com/o/a/releases/download/v1/a.jar' },
						{ file: 'b.jar', url: 'https://cdn.modrinth.com/data/xyz/versions/1/b.jar' },
					],
				},
				ender: { mods: ['gh:o/c', 'mr:sodium', { spec: 'github:o/a' }] },
			},
		},
		{ formats: { ender: { mods: ['gh:o/c'] } } },
	];

	expect(releasedByPacks(packs)).toEqual(['o/a', 'o/c']);
});

describe('searching hosts by topic', () => {
	const host = answer => {
		const asked = [];

		return { asked, adapter: { withTopic: async topic => (asked.push(topic), answer(topic)) } };
	};

	test('leaves a host that rate-limits it after the first refusal, and goes on past any other failure', async () => {
		const refusing = host(() => {
			throw new RateLimited('Codeberg asks to be left alone', Date.now() + 60_000);
		});
		const flaky = host(topic => {
			if (topic === 'b') throw new Error('Gitlab 500 for /projects');

			return [`me/${topic}`];
		});
		const found = await searchTopics({
			hosts: { codeberg: refusing.adapter, gitlab: flaky.adapter },
			topics: ['a', 'b', 'c'],
			found: new Set(),
			deadline: Date.now() + 60_000,
			log: () => {},
		});

		expect(refusing.asked).toEqual(['a']);
		expect(flaky.asked).toEqual(['a', 'b', 'c']);
		expect([...found]).toEqual(['gitlab:me/a', 'gitlab:me/c']);
	});

	test('asks nothing once out of time, leaving the topics for the next night', async () => {
		const late = host(topic => [topic]);
		const said = [];

		await searchTopics({
			hosts: { gitlab: late.adapter },
			topics: ['a'],
			found: new Set(),
			deadline: Date.now() - 1,
			log: line => said.push(line),
		});

		expect(late.asked).toEqual([]);
		expect(said[0]).toBe('gitlab topics :: out of time from a on; they wait for the next discovery');
	});
});

describe('repositories that call themselves a modpack', () => {
	/** A repository search over repositories made on these days, each its own, answering a page of 100 at a time. */
	const searchMade = days => {
		const asked = [];
		const search = async (query, page) => {
			const [, from, to] = query.match(/created:(\S+)\.\.(\S+)$/);

			asked.push(`${from}..${to} p${page}`);

			const matching = days.map((day, at) => ({ day, at })).filter(({ day }) => day >= from && day <= to);
			const items = matching
				.slice(0, RESULT_CAP)
				.slice((page - 1) * 100, page * 100)
				.map(({ at }) => ({ full_name: `o/pack${at}` }));

			return { total_count: matching.length, items };
		};

		return { search, asked };
	};

	const sweeping = (search, state, deadline = Date.now() + 60_000) => {
		const checked = [];

		return {
			checked,
			run: searchNamedPacks({
				state,
				check: async names => {
					checked.push(names);

					return names.filter(name => name.endsWith('7'));
				},
				deadline,
				search,
				today: Date.parse('2026-12-05'),
				sleep: async () => {},
				log: () => {},
			}),
		};
	};

	test('are each found in the first sweep, a span of days matching more than search answers split until each answers in full', async () => {
		const days = [...Array(1500)].map((_, at) => (at < 900 ? '2015-06-01' : '2024-03-01'));
		const { search, asked } = searchMade(days);
		const { checked, run } = sweeping(search, namedSweep(Date.parse('2026-12-05')));

		const { state, found } = await run;

		expect(checked.flat()).toHaveLength(1500);
		expect(found).toHaveLength(150);
		expect(asked[0]).toBe('2008-01-01..2026-12-05 p1');
		expect(asked.filter(query => query.endsWith('p1')).length).toBeGreaterThan(2);
		expect(state).toEqual({ started: '2026-12-05', spans: [] });
	});

	test('leave the spans the deadline did not reach for the next discovery, keeping what each span searched found', async () => {
		const { search } = searchMade(['2015-06-01', '2024-03-01']);
		const start = {
			started: '2026-12-01',
			spans: [
				['2008-01-01', '2019-12-31'],
				['2020-01-01', '2026-12-01'],
			],
		};
		const { run } = sweeping(search, start, 0);

		expect((await run).state).toEqual(start);
	});

	test('once a sweep ends, search only those pushed to since the day before it started', async () => {
		const asked = [];
		const search = async query => {
			asked.push(query);

			return { total_count: 0, items: [] };
		};
		const { run } = sweeping(search, { started: '2026-12-01', spans: [] });

		const { state } = await run;

		expect(asked).toEqual([`${NAMED_PACKS} pushed:>=2026-11-30 created:2008-01-01..2026-12-05`]);
		expect(state).toEqual({ started: '2026-12-05', pushed: '2026-11-30', spans: [] });
	});

	test('are listed for a CurseForge instance file or manifest at their root, by the name GitHub has for them', async () => {
		const roots = {
			'o/instance': ['minecraftinstance.json', 'config'],
			'o/manifest': ['manifest.json', 'overrides'],
			'o/deeper': ['client'],
			'o/empty': undefined,
		};
		const ask = async query =>
			Object.fromEntries(
				[...query.matchAll(/(r\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\)/g)].map(
					([, alias, owner, name]) => {
						const entries = roots[`${owner}/${name}`];

						return [
							alias,
							{
								nameWithOwner: `${owner}/${name}`.toUpperCase(),
								object: entries && { entries: entries.map(entry => ({ name: entry })) },
							},
						];
					},
				),
			);

		expect(await withCurseForgeFiles(Object.keys(roots), { ask })).toEqual(['O/INSTANCE', 'O/MANIFEST']);
	});

	test('are asked about again in halves when GitHub refuses a batch, so only the one it refuses is passed over', async () => {
		const said = [];
		const ask = async query => {
			if (query.includes('"blocked"')) throw new Error('Repository access blocked');

			return Object.fromEntries(
				[...query.matchAll(/(r\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\)/g)].map(
					([, alias, owner, name]) => [
						alias,
						{ nameWithOwner: `${owner}/${name}`, object: { entries: [{ name: 'manifest.json' }] } },
					],
				),
			);
		};

		const found = await withCurseForgeFiles(['o/a', 'o/blocked', 'o/b'], { ask, log: line => said.push(line) });

		expect(found).toEqual(['o/a', 'o/b']);
		expect(said).toEqual(['Passed over o/blocked :: Repository access blocked']);
	});

	test('stop at the rate limit, which every other batch would meet too', async () => {
		const ask = async () => {
			throw new RateLimited('limited', Date.now() + 60_000);
		};

		await expect(withCurseForgeFiles(['o/a', 'o/b'], { ask })).rejects.toBeInstanceOf(RateLimited);
	});
});

describe('gists kept by those who publish an ender pack', () => {
	const pack = { files: { 'ender.pack.json': {} } };
	const notes = { files: { 'notes.md': {} } };

	test('asks only those who publish an ender pack listed, in a gist or a repository, each once', () => {
		const packs = [
			{ repo: 'p/abc', host: 'gist', formats: { ender: {} } },
			{ repo: 'p/def', host: 'gist', formats: { ender: {} } },
			{ repo: 'q/pack', host: 'github', formats: { ender: {}, packwiz: {} } },
			{ repo: 'r/pack', host: 'github', formats: { packwiz: {} } },
		];

		expect(enderOwners(packs)).toEqual(['p', 'q']);
	});

	test('lists each gist holding an ender pack, passes over an owner GitHub no longer has, and keeps what it found at the rate limit', async () => {
		const asked = [];
		const said = [];
		const gists = {
			p: [
				{ id: 'ABC', ...pack },
				{ id: 'def', ...notes },
			],
			q: [{ id: '123', ...pack }],
			s: [{ id: '456', ...pack }],
		};
		const list = async owner => {
			asked.push(owner);

			if (owner === 'gone') throw Object.assign(new Error('GitHub 404'), { status: 404 });
			if (owner === 'r') throw new RateLimited("GitHub's gists answered 403", Date.now() + 60_000);

			return gists[owner];
		};

		const found = await findGists(['p', 'gone', 'q', 'r', 's'], { list, log: line => said.push(line) });

		expect(found).toEqual(['gist:abc', 'gist:123']);
		expect(asked).toEqual(['p', 'gone', 'q', 'r']);
		expect(said[0]).toStartWith('Stopped listing gists at the rate limit');
	});

	test('lets any other failure stop discovery', async () => {
		const list = async () => {
			throw Object.assign(new Error('GitHub 500'), { status: 500 });
		};

		await expect(findGists(['p'], { list, log: () => {} })).rejects.toThrow('GitHub 500');
	});
});
