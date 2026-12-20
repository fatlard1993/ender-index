import { readStorage, writeStorage } from '@vanilla-bean/components';

import { collectionKey, starKey } from './search';

const SELECTED_KEY = 'ender-index:instance';

/** Where the page keeps the key ender web hands it, under this origin, which names ender web's port. */
const KEY_STORE = 'ender-web:key';

let key = readStorage(KEY_STORE) ?? undefined;

/**
 * Takes the key ender web makes each time it starts from the address it opened, #ender-key=..., and keeps it, so every
 * call to ender web carries it: what holds no key is refused, which keeps out any program on this machine but this page.
 * The address loses it, so a bookmark or a shared link never carries it.
 */
export const takeKey = ({
	place = location,
	keep = writeStorage,
	replace = url => history.replaceState(history.state, '', url),
} = {}) => {
	const given = /^#ender-key=([0-9a-f]+)$/.exec(place.hash)?.[1];

	if (!given) return;

	key = given;
	keep(KEY_STORE, given);
	replace(`${place.pathname}${place.search}`);
};

/** The key the page holds, as each call to ender web sends it. */
export const keyHeaders = () => (key ? { 'x-ender-key': key } : {});

const FOLLOW_EVERY = 500;

/** Where ender records a mod by its repository: the same host and name the index lists it under. */
const REPOSITORY_SOURCES = new Set(['github', 'codeberg', 'gitlab']);

const listeners = new Set();
const jobListeners = new Set();

const state = {
	all: [],
	instances: [],
	selected: undefined,
	installed: new Set(),
	busy: new Set(),
	error: undefined,
	jobs: new Map(),
	stars: undefined,
	starsError: undefined,
	login: undefined,
	organizations: [],
	accountError: undefined,
	players: undefined,
	playersError: undefined,
	upgrade: undefined,
	ender: undefined,
	config: undefined,
	configError: undefined,
};

const notify = () => {
	for (const listener of listeners) listener(state);
};

const notifyJobs = () => {
	for (const listener of jobListeners) listener(state.jobs);
};

const listen = (set, listener, signal) => {
	set.add(listener);
	signal?.addEventListener('abort', () => set.delete(listener));
};

/** Every repository the instance holds, asked for or pulled in by another, keyed the way the collection keys them. */
export const installedKeys = shown =>
	new Set(
		[...(shown.mods ?? []), ...(shown.installed ?? [])]
			.filter(mod => REPOSITORY_SOURCES.has(mod.source))
			.map(mod => `${mod.source}:${mod.id}`),
	);

export const lastSaid = lines => (lines.findLast(line => line.trim()) ?? '').replace(/^(ok|!!|xx|::) /, '');

export const failureOf = job =>
	job.error ??
	`${job.title} did not finish (ender exited ${job.code})${job.lines.length > 0 ? `: ${job.lines.slice(-3).join('\n')}` : ''}`;

/**
 * The jars a failed job's sync held back for naming where other programs keep logins, by the hash ender printed for
 * each: what the player can trust, one jar at a time, and nothing else.
 */
export const heldBack = job => [
	...new Set(
		(job?.lines ?? []).flatMap(line => [...line.matchAll(/\[sha256:([0-9a-f]{64})\]/g)].map(([, hash]) => hash)),
	),
];

/**
 * The source builds a failed job held because their build scripts changed since the player allowed them, by the mod
 * and commit ender printed for each, with the scripts it said were added, changed or removed.
 */
export const heldBuilds = job => {
	const lines = job?.lines ?? [];
	const held = new Map();

	for (const line of lines) {
		for (const [, key, commit] of line.matchAll(/\[build-scripts:([^\]@\s]+)@([0-9a-f]+)\]/g))
			held.set(`${key}@${commit}`, { key, commit });
	}

	const changes = lines
		.map(line =>
			line
				.trim()
				.match(/^(added|changed|removed): (.+)$/)
				?.slice(1),
		)
		.filter(Boolean);

	return [...held.values()].map(build => ({ ...build, changes: changes.map(([what, paths]) => `${what}: ${paths}`) }));
};

const call = async (method, path, body) => {
	const response = await fetch(`./api/${path}`, {
		method,
		headers: { 'content-type': 'application/json', ...keyHeaders() },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	const result = await response.json().catch(() => ({}));

	if (!response.ok) {
		throw Object.assign(new Error(result.error ?? `ender web answered ${response.status}`), {
			status: response.status,
		});
	}

	return result;
};

const named = name => `instances/${encodeURIComponent(name)}`;

const refresh = async () => {
	if (state.selected === undefined) return;

	state.installed = installedKeys(await call('GET', named(state.selected)));
	notify();
};

const reload = async () => {
	try {
		state.all = await call('GET', 'instances');
		state.error = undefined;
	} catch (error) {
		state.error = `ender could not list its instances: ${error.message}`;
		notify();

		return;
	}

	state.instances = state.all.filter(instance => instance.type === 'client');

	const names = [
		state.selected,
		readStorage(SELECTED_KEY),
		state.instances.find(instance => instance.active)?.name,
		state.instances[0]?.name,
	];

	state.selected = names.find(name => state.instances.some(instance => instance.name === name));

	await refresh().catch(() => {});
	notify();
};

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const follow = async job => {
	while (job.state === 'running') {
		await sleep(FOLLOW_EVERY);

		try {
			const { lines, next, ...shown } = await call('GET', `jobs/${encodeURIComponent(job.id)}?from=${job.next}`);

			Object.assign(job, shown, { next });
			job.lines.push(...lines);
		} catch (error) {
			Object.assign(job, { state: 'lost', error: `ender web stopped answering about ${job.title}: ${error.message}` });
		}

		notifyJobs();
	}

	return job;
};

const track = shown => {
	if (state.jobs.has(shown.id)) return state.jobs.get(shown.id);

	const job = { ...shown, lines: [], next: 0 };

	state.jobs.set(job.id, job);
	job.done = follow(job);
	notifyJobs();

	return job;
};

const start = async (method, path, body) => track((await call(method, path, body)).job);

/** ender web started from its desktop icon stops 15 minutes after the last request, so an open page asks well within that. */
export const STILL_HERE_EVERY = 5 * 60_000;

export const keepAlive = (ask = () => fetch('./api/ender').catch(() => undefined), every = STILL_HERE_EVERY) =>
	setInterval(ask, every);

/** Whether the page is served by ender web: the hosted page has no api to answer, so it never offers to change anything. */
const detect = async () => {
	const response = await fetch('./api/ender').catch(() => undefined);

	if (!response?.ok || !response.headers.get('content-type')?.includes('json')) return false;

	state.ender = await response.json();

	await reload();

	const jobs = await call('GET', 'jobs').catch(() => []);

	for (const job of jobs.filter(each => each.state === 'running').toReversed()) track(job);
	await recallHeldBack(jobs);

	keepAlive();

	return true;
};

/**
 * Each instance's newest finished job, when it held a jar back: the offer to trust it outlasts the page it was made
 * on, as ender web started from its icon is opened afresh. Its lines are read once, from the start.
 */
const recallHeldBack = async jobs => {
	const newest = new Map();

	for (const job of jobs) if (job.instance && !newest.has(job.instance)) newest.set(job.instance, job);

	for (const job of newest.values()) {
		if (job.state === 'running' || state.jobs.has(job.id)) continue;

		const { lines = [], next = 0 } = await call('GET', `jobs/${encodeURIComponent(job.id)}?from=0`).catch(() => ({}));

		if (heldBack({ lines }).length === 0 && heldBuilds({ lines }).length === 0) continue;

		const kept = { ...job, lines, next };

		kept.done = Promise.resolve(kept);
		state.jobs.set(job.id, kept);
	}

	notifyJobs();
};

let detected;

const finished = async (job, { reloading = true } = {}) => {
	await job.done;

	if (reloading) await reload();
	if (job.state !== 'done') throw Object.assign(new Error(failureOf(job)), { job });

	return job;
};

const change = async (verb, specs, keys, { build = false } = {}) => {
	for (const key of keys) state.busy.add(key);
	notify();

	try {
		const job = await finished(
			await start('POST', `${named(state.selected)}/${verb}`, { specs, ...(build ? { build } : {}) }),
			{
				reloading: false,
			},
		);

		return job.lines.join('\n');
	} finally {
		for (const key of keys) state.busy.delete(key);
		await refresh().catch(() => notify());
	}
};

let starsAsked;

/**
 * The player's GitHub stars, asked of ender web once. An ender too old to keep them answers 404, and the page then
 * offers nothing of stars; any other refusal, such as no account to sign in with, is kept to be said.
 */
const loadStars = () =>
	(starsAsked ??= call('GET', 'stars')
		.then(({ repositories }) => {
			state.stars = new Set(repositories.map(repository => starKey({ host: 'github', repo: repository })));
		})
		.catch(error => {
			if (error.status !== 404) state.starsError = error.message;
		})
		.finally(notify));

let accountAsked;

/** Who ender signs in to GitHub as, asked once; an ender too old to say answers 404, and the page asks nothing as them. */
const loadAccount = () =>
	(accountAsked ??= call('GET', 'account')
		.then(({ login, organizations = [] }) => {
			state.login = login;
			state.organizations = organizations;
		})
		.catch(error => {
			if (error.status !== 404) state.accountError = error.message;
		})
		.finally(notify));

let playersAsked;

/** Who can play: ender's accounts, offline and Microsoft; null from an ender too old to say, which answers 404. */
const loadPlayers = () =>
	(playersAsked ??= call('GET', 'players')
		.then(players => {
			state.players = players;
		})
		.catch(error => {
			if (error.status === 404) state.players = null;
			else state.playersError = error.message;
		})
		.finally(notify));

let configAsked;

/** ender's own settings, as ender config --json says them; null from an ender too old to say, which answers 404. */
const loadConfig = () =>
	(configAsked ??= call('GET', 'config')
		.then(config => {
			state.config = config;
		})
		.catch(error => {
			if (error.status === 404) state.config = null;
			else state.configError = error.message;
		})
		.finally(notify));

/** Each change answers with the settings ender holds afterwards, which the page then shows. */
const changeConfig = async (key, value) => {
	state.config = await call('PUT', 'config', { key, value });
	state.configError = undefined;
	notify();
};

/** Each change answers with the accounts ender holds afterwards, which the page then shows. */
const changePlayers = async (method, path, body) => {
	state.players = await call(method, path, body);
	state.playersError = undefined;
	notify();
};

/** Whether release `latest` is past `current`, by their dotted numbers. */
export const isNewer = (latest, current) => {
	const parts = version => version.split(/[.+-]/).slice(0, 3).map(Number);
	const [a, b] = [parts(latest), parts(current)];

	for (let index = 0; index < 3; ++index) {
		if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
	}

	return false;
};

/** Whether a newer ender is out than the one serving the page. */
export const updateReady = upgrade =>
	Boolean(upgrade?.latest && upgrade.current && isNewer(upgrade.latest, upgrade.current));

let upgradeAsked;

/** Which ender serves the page, the newest release, and who upgrades it; null from an ender too old to say. */
const loadUpgrade = ({ again = false } = {}) => {
	if (again) upgradeAsked = undefined;

	return (upgradeAsked ??= call('GET', again ? 'upgrade?again' : 'upgrade')
		.then(upgrade => {
			state.upgrade = upgrade;
		})
		.catch(error => {
			state.upgrade = error.status === 404 ? null : { error: error.message };
		})
		.finally(notify));
};

/**
 * Waits until the page is served by an ender other than `before`, asking every half second, for up to `seconds`: by
 * its version after an upgrade, or by when it started after a restart that kept the version.
 */
export const servedBy = async (
	before,
	{ seconds = 30, ask = () => call('GET', 'ender'), by = answer => answer?.version } = {},
) => {
	for (let waited = 0; waited < seconds * 2; ++waited) {
		await new Promise(resolve => setTimeout(resolve, 500));

		const now = by(await ask().catch(() => undefined));

		if (now && now !== before) return now;
	}

	throw new Error(`ender did not come back within ${seconds} seconds; open Ender again`);
};

/** Where the page keeps, across its reload, which ender an upgrade it started brought up. */
export const UPGRADED_KEY = 'ender-upgraded-to';

/**
 * Upgrades ender as a job, then asks it to restart as the new binary and reloads the page once that answers, so the
 * page and every job after are the new ender's. `onStage` hears each step: `{ job }` as the download goes, then
 * `{ restarting: true }`, then `{ waiting: true }` until the new ender answers.
 */
const upgradeEnder = async (onStage = () => {}) => {
	const before = state.upgrade?.current;
	const job = await start('POST', 'upgrade');
	const following = new AbortController();

	listen(jobListeners, () => onStage({ job }), following.signal);
	onStage({ job });

	try {
		await finished(job, { reloading: false });
	} finally {
		following.abort();
	}

	onStage({ restarting: true });
	await call('POST', 'restart');
	onStage({ waiting: true });
	writeStorage(UPGRADED_KEY, await servedBy(before));
	window.location.reload();
};

/** The version an upgrade the page started brought up, once, when the page is now served by it. */
export const upgradedTo = current => {
	const to = readStorage(UPGRADED_KEY);

	writeStorage(UPGRADED_KEY, undefined);

	return to && to === current ? to : undefined;
};

/** Restarts ender web as what its checkout now holds, and reloads the page once the restarted one answers. */
const restartEnder = async () => {
	const started = answer => answer?.started;
	const before = started(await call('GET', 'ender'));

	await call('POST', 'restart');
	await servedBy(before, { by: started });
	window.location.reload();
};

const playerPath = name => `players/${encodeURIComponent(name)}`;

const starPath = entry => `stars/${entry.repo.split('/').map(encodeURIComponent).join('/')}`;

export const local = {
	ready: () => (detected ??= detect().catch(() => false)),
	/** Forgets whether ender web serves the page, so the next ready() asks again. */
	askAgain: () => {
		detected = undefined;
		upgradeAsked = undefined;
	},
	get instances() {
		return state.instances;
	},
	/** Every instance on this machine, servers too. */
	get all() {
		return state.all;
	},
	get error() {
		return state.error;
	},
	reload,
	details: name => call('GET', named(name)),
	/** Each of these starts a job and answers it; finished(job) waits for it to end. */
	create: wanted => start('POST', 'instances', wanted),
	importPack: source => start('POST', 'import', { source }),
	/** Make an instance of a pack the page made, whole, under this name; answers the job that imports it. */
	importMadePack: (pack, name) => start('POST', 'import', { pack, name }),
	update: name => start('POST', `${named(name)}/update`),
	/** `into` is where the game goes once it is up, a `world` by its folder or a `server` by its address, or neither. */
	launch: (name, { update = false, reviewed = false, into = {} } = {}) =>
		start('POST', `${named(name)}/launch`, { update, reviewed, ...into }),
	remove: name => start('DELETE', named(name)),
	dropFrom: (name, specs) => start('POST', `${named(name)}/drop`, { specs }),
	/** Add mods to an instance by spec; one its pack names, with no version, follows the pack's again. */
	addTo: (name, specs) => start('POST', `${named(name)}/add`, { specs }),
	/** Turn an optional entry a pack offers on or off, by the key ender lists it under; answers the job that syncs it. */
	setOptional: (name, key, on) => start('POST', `${named(name)}/optional`, { key, on }),
	/** The versions of the gist pack an instance follows, newest first, and the one it holds, if it holds one. */
	revisions: name => call('GET', `${named(name)}/revisions`),
	support: name => call('GET', `${named(name)}/support`),
	suggestions: name => call('GET', `${named(name)}/suggest`),
	suggest: (name, mods) => call('POST', `${named(name)}/suggest`, { mods }),
	notNow: name => call('POST', `${named(name)}/suggest`, { dismiss: true }),
	crash: name => call('GET', `${named(name)}/crash`),
	/** Hold an instance's pack at one of its versions, or 'latest' to follow the newest; answers the job that syncs it. */
	holdRevision: (name, revision) => start('POST', `${named(name)}/revision`, { revision }),
	finished,
	/**
	 * Trust the jars a finished job held back, then install them; answers the job that does. When ender web has nothing
	 * it can run for that, the jars are trusted all the same, and the error it throws says so, marked `trusted`.
	 */
	trustAndRetry: async job => {
		for (const sha256 of heldBack(job)) await call('POST', 'trust', { sha256 });

		try {
			return await start('POST', `jobs/${encodeURIComponent(job.id)}/again`);
		} catch (error) {
			throw Object.assign(error, { trusted: error.status === 409 });
		}
	},
	/** What changed in a held build's scripts, as git prints a diff; undefined when ender cannot say. */
	buildDiff: async ({ key, commit }) =>
		(await call('GET', `builds?${new URLSearchParams({ key, commit })}`)).diff ?? undefined,
	/** Allow the build scripts a finished job was held for, as they were held, then run it again; answers that job. */
	allowBuildsAndRetry: async job => {
		for (const { key, commit } of heldBuilds(job)) await call('POST', 'builds', { key, commit });

		return start('POST', `jobs/${encodeURIComponent(job.id)}/again`);
	},
	jobFor: name => [...state.jobs.values()].findLast(job => job.instance === name),
	watchJobs: (listener, signal) => listen(jobListeners, listener, signal),
	publishInstance: (name, { fresh = false } = {}) => call('POST', `${named(name)}/gist`, fresh ? { fresh } : {}),
	publishPack: pack => call('POST', 'gists', { pack }),
	get selected() {
		return state.selected;
	},
	select: async name => {
		state.selected = name;

		writeStorage(SELECTED_KEY, name);

		state.installed = new Set();
		notify();
		await refresh();
	},
	/** The keys of what the chosen instance has installed, as ender last said: a new set each time it says. */
	get installed() {
		return state.installed;
	},
	isInstalled: entry => state.installed.has(collectionKey(entry)),
	isBusy: entry => state.busy.has(collectionKey(entry)),
	/** build allows ender to build what has no jar from its source. */
	add: (entries, specFor, { build = false } = {}) =>
		change('add', entries.map(specFor), entries.map(collectionKey), { build }),
	drop: (entries, specFor) => change('drop', entries.map(specFor), entries.map(collectionKey)),
	subscribe: (listener, signal) => listen(listeners, listener, signal),
	/** The keys of every repository the player starred, or undefined until ender web has said. */
	get starred() {
		return state.stars;
	},
	get starsError() {
		return state.starsError;
	},
	loadStars,
	/** The GitHub login ender acts as, or undefined until it has said, or when it has none. */
	get login() {
		return state.login;
	},
	/** The organizations that GitHub login belongs to, as its own token sees them; none from an ender too old to say. */
	get organizations() {
		return state.organizations;
	},
	get accountError() {
		return state.accountError;
	},
	loadAccount,
	/** ender's accounts as { fallback, accounts }; undefined until it has said, null when it is too old to. */
	get players() {
		return state.players;
	},
	get playersError() {
		return state.playersError;
	},
	loadPlayers,
	/** Asks again, as after a sign in finishes outside these calls. */
	refreshPlayers: () => {
		playersAsked = undefined;

		return loadPlayers();
	},
	addPlayer: name => changePlayers('POST', 'players', { name }),
	usePlayer: name => changePlayers('POST', `${playerPath(name)}/use`),
	removePlayer: name => changePlayers('DELETE', playerPath(name)),
	/** Microsoft's device code sign in, as a job whose lines carry the code to type. */
	signIn: () => start('POST', 'sign-in'),
	/** ender's own settings, a key as only whether it is set; undefined until it has said, null when it is too old to. */
	get config() {
		return state.config;
	},
	get configError() {
		return state.configError;
	},
	loadConfig,
	refreshConfig: () => {
		configAsked = undefined;
		state.configError = undefined;

		return loadConfig();
	},
	/** Changes one of ender's settings; null leaves it to the default. */
	changeConfig,
	/** What ender set holds for one instance, unset as null. */
	instanceSettings: name => call('GET', `${named(name)}/settings`),
	/** Changes one of an instance's settings, null leaving it to ender's; answers the settings it then holds. */
	changeInstanceSetting: (name, key, value) => call('PUT', `${named(name)}/settings`, { key, value }),
	/** Moves an instance and its mods to another game version, as a job. */
	moveMinecraft: (name, version) => start('PUT', `${named(name)}/settings`, { key: 'minecraft', value: version }),
	get upgrade() {
		return state.upgrade;
	},
	/** Which ender serves the page, where it is installed, where it keeps its data, and whether Terminal has it. */
	get ender() {
		return state.ender;
	},
	/** Asks ender to link Ender.app's ender into a Mac's Terminal, which macOS asks the user's password for, and keeps how Terminal then stands. */
	linkTerminal: async () => {
		state.ender = { ...state.ender, terminal: await call('POST', 'terminal') };
		notify();
	},
	loadUpgrade,
	upgradeEnder,
	restartEnder,
	/** One instance plays as this player; null returns it to the active one. */
	assignPlayer: async (name, player) => {
		await call('PUT', `${named(name)}/player`, { player });
		await reload();
	},
	/** Each files an issue on the index as that account, and answers its link. */
	ask: (entry, kind) => call('POST', 'asks', { kind, mod: collectionKey(entry) }),
	listPack: pack => call('POST', 'listings', { pack }),
	listMod: mod => call('POST', 'listings', { mod }),
	canStar: entry => state.stars !== undefined && (entry.host ?? 'github') === 'github',
	isStarred: entry => state.stars?.has(starKey(entry)) ?? false,
	star: async (entry, starring) => {
		await call(starring ? 'PUT' : 'DELETE', starPath(entry));

		if (starring) state.stars.add(starKey(entry));
		else state.stars.delete(starKey(entry));

		notify();
	},
};
