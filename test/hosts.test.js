import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, setSystemTime, spyOn, test } from 'bun:test';

import {
	DATA,
	RELEASE_BATCH,
	checkReleases,
	crawlEach,
	crawlOrder,
	parseLine,
	pictureFiles,
	recordPath,
	spendingLine,
	waitForReset,
	writeJsonLines,
} from '../src/crawl';
import { RateLimited } from '../src/fetch';
import { kindOf } from '../src/github';
import { assetOf } from '../src/gitlab';

describe('repositories on other hosts', () => {
	test('a line names its host, and a bare owner/repo is GitHub', () => {
		expect(parseLine('CaffeineMC/lithium')).toEqual({ host: 'github', name: 'CaffeineMC/lithium' });
		expect(parseLine('codeberg:enjarai/do-a-barrel-roll')).toEqual({
			host: 'codeberg',
			name: 'enjarai/do-a-barrel-roll',
		});
		expect(parseLine('gitlab:group/sub/project')).toEqual({ host: 'gitlab', name: 'group/sub/project' });
		expect(() => parseLine('sourcehut:a/b')).toThrow('Unknown host "sourcehut"');
	});

	test("each host's records live apart, where no GitHub owner can collide", () => {
		expect(recordPath({ host: 'github', name: 'a/b' })).toBe(join(DATA, 'mods', 'a/b.json'));
		expect(recordPath({ host: 'codeberg', name: 'a/b' })).toBe(join(DATA, 'mods', 'codeberg.org', 'a/b.json'));
		expect(recordPath({ host: 'gitlab', name: 'g/s/p' })).toBe(join(DATA, 'mods', 'gitlab.com', 'g/s/p.json'));
	});

	// GitLab names a link for display; the file it leads to is what says whether it is a jar.
	test('a GitLab release link is named by the file it leads to', () => {
		expect(
			assetOf({
				id: 1,
				name: 'Mod jar',
				url: 'https://x.invalid/a',
				direct_asset_url: 'https://cdn.example/v/autokey-1.1.2%2B1.20.6.jar',
			}),
		).toEqual({
			id: 1,
			name: 'autokey-1.1.2+1.20.6.jar',
			browser_download_url: 'https://cdn.example/v/autokey-1.1.2%2B1.20.6.jar',
		});
		expect(assetOf({ id: 2, name: 'Modrinth', url: 'https://modrinth.com/mod/x' }).name).toBe('x');
	});

	test("a link to a CI job's artifact is read from the file, not GitLab's page about it", () => {
		expect(
			assetOf({ id: 3, url: 'https://gitlab.com/g/p/-/jobs/42/artifacts/file/build/libs/mod-1.0.jar' })
				.browser_download_url,
		).toBe('https://gitlab.com/g/p/-/jobs/42/artifacts/raw/build/libs/mod-1.0.jar');
	});
});

describe('downloads', () => {
	test('stop at the limit when the host declares no size', async () => {
		const { download } = await import('../src/crawl');
		const limit = 4 * 1024 * 1024;
		const chunk = new Uint8Array(1024 * 1024);
		let sent = 0;
		const server = Bun.serve({
			port: 0,
			fetch: () =>
				new Response(
					new ReadableStream({
						pull(controller) {
							if (sent > limit + chunk.length) return controller.close();

							sent += chunk.length;
							controller.enqueue(chunk);
						},
					}),
				),
		});
		const directory = await mkdtemp(join(tmpdir(), 'ender-download-'));
		const path = join(directory, 'oversized.jar');

		try {
			await expect(download(`http://localhost:${server.port}/big.jar`, path, { limit })).rejects.toThrow(
				`past the ${limit} byte limit`,
			);
		} finally {
			server.stop();
			await rm(directory, { recursive: true, force: true });
		}
	});
});

describe('the response cache', () => {
	test('is read once however many ask for it at once', async () => {
		const { CACHE, lastFetched } = await import('../src/github');
		const original = Bun.file;
		let reads = 0;

		await Bun.write(CACHE, JSON.stringify({ '/repos/a/b': { etag: 'x', fetched: 5, body: {} } }));

		Bun.file = (...args) => {
			if (args[0] === CACHE) ++reads;

			return original(...args);
		};

		try {
			const ages = await Promise.all(Array.from({ length: 50 }, () => lastFetched('/repos/a/b')));

			expect(ages.every(age => age === 5)).toBe(true);
			expect(reads).toBe(1);
		} finally {
			Bun.file = original;
		}
	});
});

describe('releases switched off', () => {
	const answering = status => {
		const original = globalThis.fetch;

		globalThis.fetch = async () => new Response('{}', { status });

		return () => (globalThis.fetch = original);
	};

	test('read as none on Codeberg, which answers 404', async () => {
		const restore = answering(404);

		try {
			expect(await (await import('../src/codeberg')).releases('a/b')).toEqual([]);
		} finally {
			restore();
		}
	});

	test('read as none on GitLab, which answers 403', async () => {
		const restore = answering(403);

		try {
			expect(await (await import('../src/gitlab')).releases('a/b')).toEqual([]);
		} finally {
			restore();
		}
	});

	test('but other failures still fail', async () => {
		const restore = answering(401);

		try {
			await expect((await import('../src/codeberg')).releases('a/b')).rejects.toThrow('Codeberg 401');
		} finally {
			restore();
		}
	});
});

describe('a gist', () => {
	test('is asked for with no token, which an App installation is refused for gists', async () => {
		const original = globalThis.fetch;
		const token = process.env.GITHUB_TOKEN;
		const asked = [];

		globalThis.fetch = async (url, init) => {
			asked.push({ url: String(url), headers: new Headers(init?.headers) });

			return Response.json({ id: 'abc', files: {} });
		};
		process.env.GITHUB_TOKEN = 'test';

		try {
			const { gist } = await import('../src/github');

			expect(await gist('abc')).toEqual({ id: 'abc', files: {} });
			expect(asked.map(({ url, headers }) => [url, headers.has('authorization')])).toEqual([
				['https://api.github.com/gists/abc', false],
			]);
		} finally {
			globalThis.fetch = original;
			process.env.GITHUB_TOKEN = token;
			if (token === undefined) delete process.env.GITHUB_TOKEN;
		}
	});

	test('answered 403 is left for later at the reset GitHub gives, not failed', async () => {
		const original = globalThis.fetch;

		globalThis.fetch = async () =>
			new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '7', 'x-ratelimit-reset': '1795216739' } });

		try {
			const { gist } = await import('../src/github');
			const error = await gist('abc').catch(caught => caught);

			expect(error).toBeInstanceOf(RateLimited);
			expect(error.resetAt).toBe(1795216739 * 1000);
		} finally {
			globalThis.fetch = original;
		}
	});
});

describe('a readme', () => {
	const answering = (body, status = 200) => {
		const original = globalThis.fetch;
		const token = process.env.GITHUB_TOKEN;

		globalThis.fetch = async () => Response.json(body, { status });
		process.env.GITHUB_TOKEN = 'test';

		return () => {
			globalThis.fetch = original;
			process.env.GITHUB_TOKEN = token;
			if (token === undefined) delete process.env.GITHUB_TOKEN;
		};
	};

	test('is the one GitHub shows, or none when it answers 404', async () => {
		const { readme } = await import('../src/github');
		let restore = answering({ path: 'docs/README.md' });

		try {
			expect(await readme('a/b')).toBe('docs/README.md');
		} finally {
			restore();
		}

		restore = answering({ message: 'Not Found' }, 404);

		try {
			expect(await readme('a/b')).toBeNull();
		} finally {
			restore();
		}
	});

	test('is the readme file at the root on Codeberg', async () => {
		const restore = answering([
			{ type: 'dir', name: 'readme', path: 'readme' },
			{ type: 'file', name: 'README.md', path: 'README.md' },
		]);

		try {
			expect(await (await import('../src/codeberg')).readme('a/b')).toBe('README.md');
		} finally {
			restore();
		}
	});

	test('is named by the page GitLab gives for it', async () => {
		const { readmePath } = await import('../src/gitlab');

		expect(readmePath('https://gitlab.com/g/p/-/blob/main/docs/Read%20Me.md')).toBe('docs/Read Me.md');
		expect(readmePath(null)).toBeNull();
	});
});

describe('a request', () => {
	const serving = (statuses, headers) => {
		let asked = 0;
		const server = Bun.serve({
			port: 0,
			fetch: () => new Response('ok', { status: statuses[asked++] ?? 200, headers }),
		});

		return { server, url: `http://localhost:${server.port}/`, asked: () => asked };
	};

	test('is asked again after a server error', async () => {
		const { fetchSteady } = await import('../src/fetch');
		const { server, url, asked } = serving([502, 503]);

		try {
			expect((await fetchSteady(url, undefined, { pauses: [0, 0] })).status).toBe(200);
			expect(asked()).toBe(3);
		} finally {
			server.stop();
		}
	});

	test('gives the last server error back when it persists, and other answers at once', async () => {
		const { fetchSteady } = await import('../src/fetch');
		const failing = serving([500, 500, 500]);
		const missing = serving([404]);

		try {
			expect((await fetchSteady(failing.url, undefined, { pauses: [0, 0] })).status).toBe(500);
			expect(failing.asked()).toBe(3);
			expect((await fetchSteady(missing.url, undefined, { pauses: [0, 0] })).status).toBe(404);
			expect(missing.asked()).toBe(1);
		} finally {
			failing.server.stop();
			missing.server.stop();
		}
	});

	test('waits as long as a 429 asks when that is short, a minute when it does not say, and gives back one that asks for longer', async () => {
		const { fetchSteady } = await import('../src/fetch');
		const soon = serving([429, 429], { 'retry-after': '0' });
		const later = serving([429], { 'retry-after': '3600' });
		const reset = serving([429], { 'ratelimit-reset': String(Math.floor(Date.now() / 1000)) });

		try {
			expect((await fetchSteady(soon.url, undefined, { pauses: [0, 0] })).status).toBe(200);
			expect(soon.asked()).toBe(3);
			expect((await fetchSteady(later.url, undefined, { pauses: [0, 0] })).status).toBe(429);
			expect(later.asked()).toBe(1);
			expect((await fetchSteady(reset.url, undefined, { pauses: [0, 0] })).status).toBe(200);
			expect(reset.asked()).toBe(2);

			const unsaid = serving([429, 429]);

			try {
				expect((await fetchSteady(unsaid.url, undefined, { pauses: [0, 0], unsaid: 0 })).status).toBe(200);
				expect(unsaid.asked()).toBe(3);
			} finally {
				unsaid.server.stop();
			}
		} finally {
			soon.server.stop();
			later.server.stop();
			reset.server.stop();
		}
	});
	test("one request's 429 holds every request to its host until the wait it asked for is over", async () => {
		const { fetchSteady } = await import('../src/fetch');
		const times = [];
		const server = Bun.serve({
			port: 0,
			fetch: () => {
				times.push(Date.now());

				return times.length === 1
					? new Response(null, { status: 429, headers: { 'retry-after': '1' } })
					: new Response('ok');
			},
		});
		const url = `http://localhost:${server.port}/`;

		const said = spyOn(console, 'error').mockImplementation(() => {});
		const held = () => said.mock.calls.some(([line]) => line.includes('answered 429'));

		try {
			const first = fetchSteady(url, undefined, { pauses: [0, 0] });

			while (!held()) await Bun.sleep(5);

			const second = await fetchSteady(url, undefined, { pauses: [0, 0] });

			expect(second.status).toBe(200);
			expect((await first).status).toBe(200);
			expect(times).toHaveLength(3);
			expect(Math.min(times[1], times[2]) - times[0]).toBeGreaterThanOrEqual(950);
		} finally {
			said.mockRestore();
			server.stop();
		}
	});
});

describe('the rate limit', () => {
	test("a host's 429 that asks for longer than a short wait is its rate limit, lifting when it says", async () => {
		const { limitedBy, RateLimited } = await import('../src/fetch');
		const now = Date.now();
		const limited = limitedBy('GitLab', new Response(null, { status: 429, headers: { 'retry-after': '600' } }));
		const unsaid = limitedBy('Codeberg', new Response(null, { status: 429 }));

		expect(limited).toBeInstanceOf(RateLimited);
		expect(limited.resetAt - now).toBeWithin(600_000, 601_000);
		expect(limited.message).toStartWith('GitLab asks to be left alone until ');
		expect(unsaid.resetAt - now).toBeWithin(60_000, 61_000);
	});

	test('is waited out when it resets inside the time budget, and stops the crawl when it does not', () => {
		const now = 1_000_000;

		expect(waitForReset(now + 60_000, now + 3_600_000, now)).toBe(65_000);
		expect(waitForReset(now - 60_000, now + 3_600_000, now)).toBe(0);
		expect(waitForReset(now + 3_600_000, now + 60_000, now)).toBeUndefined();
	});

	test('is reported by what spent it, since only requests answered in full count', () => {
		expect(kindOf('/repos/a/b')).toBe('repository');
		expect(kindOf('/repos/a/b/releases?per_page=30')).toBe('releases');
		expect(kindOf('/repos/a/b/releases?per_page=30&page=3')).toBe('history pages');
		expect(kindOf('/search/code?q=x')).toBe('code search');
		expect(kindOf('/repos/a/b/readme')).toBe('readmes');
		expect(kindOf('/repos/a/b/contributors?per_page=100')).toBe('contributors');

		expect(
			spendingLine({
				full: { releases: 120, repository: 1480 },
				unchanged: 6200,
				remaining: 0,
				resetAt: Date.parse('2026-10-25T20:00:00Z'),
			}),
		).toBe(
			'GitHub answered 1,600 requests in full (repository 1,480, releases 120) and 6,200 unchanged, which the rate limit does not count; 0 left until 2026-10-25T20:00:00.000Z',
		);
		expect(spendingLine({ full: {}, unchanged: 0 })).toBe(
			'GitHub answered 0 requests in full and 0 unchanged, which the rate limit does not count',
		);
	});
});

describe("one host's rate limit", () => {
	afterEach(() => setSystemTime());

	const limitedOnce = (host, resetIn) => {
		const asked = [];
		let limited = false;

		return {
			asked,
			crawlRepo: async line => {
				asked.push(line);

				if (line.startsWith(`${host}:`) && !limited) {
					limited = true;

					throw new RateLimited(`${host} asks to be left alone`, Date.now() + resetIn);
				}
			},
		};
	};
	const sleep = async wait => setSystemTime(new Date(Date.now() + wait));

	test("holds back no other host's repositories, and crawls its own when it lifts", async () => {
		setSystemTime(new Date('2026-10-27T10:00:00Z'));

		const { asked, crawlRepo } = limitedOnce('gitlab', 60_000);
		const outcome = await crawlEach(['gitlab:a/x', 'gitlab:a/y', 'b/z'], {
			crawlRepo,
			sleep,
			deadline: Date.now() + 3_600_000,
		});

		expect(asked).toEqual(['gitlab:a/x', 'b/z', 'gitlab:a/x', 'gitlab:a/y']);
		expect(outcome).toEqual({ failures: [], stopped: [] });
	});

	test('crawled several at once, sets the limited host aside for every one of them, and crawls each repository once', async () => {
		setSystemTime(new Date('2026-10-27T10:00:00Z'));

		const { asked, crawlRepo } = limitedOnce('gitlab', 60_000);
		const lines = ['gitlab:a/x', 'gitlab:a/y', ...Array.from({ length: 10 }, (_, at) => `b/${at}`)];
		const outcome = await crawlEach(lines, { crawlRepo, sleep, parallel: 4, deadline: Date.now() + 3_600_000 });

		expect(outcome).toEqual({ failures: [], stopped: [] });
		expect(asked.filter(line => line === 'gitlab:a/x')).toHaveLength(2);
		expect(new Set(asked)).toEqual(new Set(lines));
		expect(asked.length).toBe(lines.length + 1);
	});

	test('past the time budget, leaves its repositories for the next crawl and says how many', async () => {
		setSystemTime(new Date('2026-10-27T10:00:00Z'));

		const { asked, crawlRepo } = limitedOnce('gitlab', 3_600_000);
		const outcome = await crawlEach(['gitlab:a/x', 'gitlab:a/y', 'b/z'], {
			crawlRepo,
			sleep,
			deadline: Date.now() + 60_000,
		});

		expect(asked).toEqual(['gitlab:a/x', 'b/z']);
		expect(outcome.stopped).toEqual([
			"gitlab asks to be left alone, past the time budget; 2 of GitLab's repositories are crawled first next time",
		]);
	});
});

test('a gist limited holds back no GitHub repository, and is left for the next crawl rather than failed', async () => {
	const asked = [];
	const outcome = await crawlEach(['gist:abc123', 'gist:def456', 'a/b'], {
		crawlRepo: async line => {
			asked.push(line);

			if (line === 'gist:abc123') throw new RateLimited("GitHub's gists answered 403", Date.now() + 3_600_000);
		},
		deadline: Date.now() + 60_000,
	});

	expect(asked).toEqual(['gist:abc123', 'a/b']);
	expect(outcome).toEqual({
		failures: [],
		stopped: [
			"GitHub's gists answered 403, past the time budget; 2 of Gist's repositories are crawled first next time",
		],
	});
});

describe('a crawl held up', () => {
	test('sets a repository aside that takes past its limit, and goes on to the rest', async () => {
		setSystemTime();

		const asked = [];
		const outcome = await crawlEach(['a/stalls', 'b/fine'], {
			crawlRepo: async line => {
				asked.push(line);

				if (line === 'a/stalls') await new Promise(() => {});
			},
			deadline: Date.now() + 60_000,
			repoLimit: 50,
		});

		expect(asked).toEqual(['a/stalls', 'b/fine']);
		expect(outcome.failures).toEqual([]);
		expect(outcome.stopped).toEqual([
			`Set aside a/stalls: it took longer than ${50 / 60_000} minutes, and is left for a later crawl`,
		]);
	});

	test('gives a repository started near the end only the budget left, and leaves it for the next crawl to go first', async () => {
		setSystemTime();

		const started = Date.now();
		const outcome = await crawlEach(['a/huge-release'], {
			crawlRepo: () => new Promise(() => {}),
			deadline: started + 80,
			repoLimit: 15 * 60_000,
		});

		expect(Date.now() - started).toBeLessThan(1000);
		expect(outcome.failures).toEqual([]);
		expect(outcome.stopped).toEqual(['Stopped at the time budget with 1 of 1 left; they are crawled first next time']);
	});

	test('a request that never answers is given up on at its limit and asked again', async () => {
		const { fetchSteady } = await import('../src/fetch');
		let asked = 0;
		const server = Bun.serve({
			port: 0,
			fetch: () => {
				asked++;

				return new Promise(() => {});
			},
		});

		try {
			await expect(
				fetchSteady(`http://localhost:${server.port}/`, undefined, { pauses: [0], limit: 100 }),
			).rejects.toThrow('took longer than 0.1s');
			expect(asked).toBe(2);
		} finally {
			server.stop(true);
		}
	});
});

describe('the order a crawl takes repositories in', () => {
	test('what packs use and the index has never read comes first, the most used first', () => {
		const ages = { 'a/old': 10, 'a/read': 5, 'm/used': 0, 'a/used': 0 };
		const demand = new Map([
			['m/used', 3],
			['a/used', 1],
			['a/read', 9],
		]);

		expect(crawlOrder(['a/old', 'a/read', 'a/used'], ['m/used'], line => ages[line], demand)).toEqual([
			'm/used',
			'a/used',
			'a/read',
			'a/old',
		]);
	});

	test('then those with a release the index has not read, before the least recently fetched', () => {
		const ages = { 'a/old': 10, 'a/new-release': 50, 'm/released': 60, 'm/quiet': 1 };

		expect(
			crawlOrder(
				['a/old', 'a/new-release'],
				['m/quiet', 'm/released'],
				line => ages[line],
				new Map(),
				new Set(['a/new-release', 'm/released']),
			),
		).toEqual(['a/new-release', 'm/released', 'a/old', 'm/quiet']);
	});

	test('takes lines differing only in case as one repository, as its host does', () => {
		expect(crawlOrder(['A/Mod', 'a/mod', 'b/x'], ['b/X', 'c/y', 'C/Y'], () => 0)).toEqual(['A/Mod', 'b/x', 'c/y']);
	});

	test("every one found on its host before any known only from Modrinth, however new Modrinth's are", () => {
		const ages = { 'a/old': 10, 'a/older': 5, 'm/new': 0, 'm/never': 0, 'a/both': 20 };

		expect(crawlOrder(['a/old', 'a/both', 'a/older'], ['m/new', 'a/both', 'm/never'], line => ages[line])).toEqual([
			'a/older',
			'a/old',
			'a/both',
			'm/new',
			'm/never',
		]);
	});
});

describe('the search file', () => {
	test('reads back as it was written, an entry to a line', async () => {
		const directory = await mkdtemp(join(tmpdir(), 'ender-lines-'));
		const path = join(directory, 'search.json');
		const entries = [
			{ repo: 'a/b', tags: ['ship'] },
			{ repo: 'c/d', description: 'Line\nbreak' },
		];

		try {
			await writeJsonLines(path, entries);

			expect(await Bun.file(path).json()).toEqual(entries);
			expect((await Bun.file(path).text()).split('\n')).toHaveLength(entries.length + 3);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});
});

describe("a repository's pictures", () => {
	test('are its images outside its sources and builds, and not its icon or logo', () => {
		expect(
			pictureFiles([
				'screenshots/sailing.png',
				'docs/img/helm.jpg',
				'.github/images/demo.gif',
				'banner.png',
				'src/main/resources/assets/boats/textures/item/helm.png',
				'src/main/resources/assets/boats/icon.png',
				'build/tmp/x.png',
				'logo.webp',
				'README.md',
			]),
		).toEqual(['screenshots/sailing.png', 'docs/img/helm.jpg', '.github/images/demo.gif']);
	});
});

describe("a personal token's allowance", () => {
	test("is not spent past the reserve kept for its owner, which waits for the hour's reset", async () => {
		const original = globalThis.fetch;
		const token = process.env.GITHUB_TOKEN;
		const resetAt = Math.floor(Date.now() / 1000) + 600;
		let asked = 0;

		globalThis.fetch = async () => {
			++asked;

			return Response.json(
				{ full_name: 'a/b' },
				{
					headers: {
						'x-ratelimit-remaining': '900',
						'x-ratelimit-reset': String(resetAt),
						'x-ratelimit-resource': 'core',
					},
				},
			);
		};
		process.env.GITHUB_TOKEN = 'test';
		process.env.CRAWL_RESERVE = '1000';

		try {
			const github = await import('../src/github');

			await github.request('/repos/a/b');

			const refused = await github.request('/repos/a/c').catch(error => error);

			expect(refused).toBeInstanceOf((await import('../src/fetch')).RateLimited);
			expect(refused.resetAt).toBe(resetAt * 1000);
			expect(asked).toBe(1);
		} finally {
			globalThis.fetch = original;
			process.env.GITHUB_TOKEN = token;
			if (token === undefined) delete process.env.GITHUB_TOKEN;
			delete process.env.CRAWL_RESERVE;
		}
	});
});

describe("the check on each repository's releases", () => {
	const DAY = 24 * 60 * 60 * 1000;
	const now = Date.parse('2026-11-02T00:00:00Z');
	const cached = (tags, newestAssets = 1, age = DAY) => ({ tags, newestAssets, fetched: now - age });
	const known = {
		'a/same': cached(['1.0', '0.9']),
		'a/newer': cached(['1.0']),
		'a/more-assets': cached(['1.0']),
		'a/stale': cached(['1.0'], 1, 8 * DAY),
		'a/moved': cached(['1.0']),
		'a/deleted-newest': cached(['1.1', '1.0']),
		'a/none': cached([], 0),
		'a/gone': cached(['1.0']),
	};
	const newest = {
		'a/same': ['1.0', 1],
		'a/newer': ['2.0', 1],
		'a/more-assets': ['1.0', 2],
		'a/stale': ['1.0', 1],
		'a/moved': ['1.0', 1],
		'a/deleted-newest': ['1.0', 1],
		'a/none': undefined,
		'a/gone': null,
	};
	const node = name => ({
		nameWithOwner: name === 'a/moved' ? 'b/moved' : name.toUpperCase(),
		description: `${name} described`,
		stargazerCount: 7,
		isArchived: false,
		isFork: false,
		parent: null,
		licenseInfo: { spdxId: 'MIT' },
		createdAt: '2026-01-01T00:00:00Z',
		pushedAt: '2026-10-01T00:00:00Z',
		releases: {
			nodes: newest[name] ? [{ tagName: newest[name][0], releaseAssets: { totalCount: newest[name][1] } }] : [],
		},
	});
	const answer = query =>
		Object.fromEntries(
			[...query.matchAll(/(r\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\)/g)].map(([, alias, owner, name]) => [
				alias,
				newest[`${owner}/${name}`] === null ? null : node(`${owner}/${name}`),
			]),
		);

	test('crawls first what has a release the index has not read, and refreshes from itself alone what has not changed', async () => {
		const asked = [];
		const { changed, steady } = await checkReleases({
			lines: [...Object.keys(known), 'a/never-read', 'codeberg:b/c'],
			known: async line => known[line],
			ask: async query => {
				asked.push(query);

				return answer(query);
			},
			log: () => {},
			now,
		});

		expect([...changed]).toEqual(['a/newer']);
		expect([...steady.keys()]).toEqual(['a/same', 'a/none']);
		expect(steady.get('a/same')).toMatchObject({
			full_name: 'A/SAME',
			stargazers_count: 7,
			license: { spdx_id: 'MIT' },
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]).not.toContain('never-read');
	});

	test('waits out a limit that resets within a minute or two', async () => {
		const slept = [];
		let limited = 1;
		const { steady } = await checkReleases({
			lines: ['a/same'],
			known: async line => known[line],
			ask: async query => {
				if (limited-- > 0) throw new RateLimited('slow down', Date.now() + 60_000);

				return answer(query);
			},
			sleep: async ms => slept.push(ms),
			log: () => {},
			now,
		});

		expect([...steady.keys()]).toEqual(['a/same']);
		expect(Math.max(...slept)).toBeGreaterThan(55_000);
	});

	test('leaves each to be read in full when GitHub fails, and asks no more once the limit is spent', async () => {
		const lines = Array.from({ length: RELEASE_BATCH * 12 }, (_, at) => `a/r${at}`);
		let asked = 0;
		const logged = [];
		const { changed, steady } = await checkReleases({
			lines,
			known: async () => cached(['1.0']),
			ask: async () => {
				asked += 1;

				throw asked === 1
					? new Error('GitHub GraphQL answered 502')
					: new RateLimited('spent', Date.now() + 60 * 60_000);
			},
			sleep: async () => {},
			log: line => logged.push(line),
			now,
		});

		expect(changed.size + steady.size).toBe(0);
		expect(asked).toBeLessThan(12);
		expect(logged.filter(line => line.startsWith('Left'))).toHaveLength(asked);
	});

	// On a day GitHub answered slowly, the check took half an hour and left the crawl no time inside its step
	test('asks no more once its share of the crawl is spent, leaving the rest to their turn', async () => {
		const lines = Array.from({ length: RELEASE_BATCH * 12 }, (_, at) => `a/r${at}`);
		let clock = 0;
		let asked = 0;
		const logged = [];
		await checkReleases({
			lines,
			known: async () => cached(['1.0']),
			ask: async query => {
				asked += 1;
				clock += 10 * 60_000;

				return answer(query);
			},
			sleep: async () => {},
			log: line => logged.push(line),
			now,
			until: 11 * 60_000,
			clock: () => clock,
		});

		expect(asked).toBe(4);
		expect(logged).toContain(`Left ${RELEASE_BATCH * 8} repositories to their turn: the check's time ran out`);
	});
});
