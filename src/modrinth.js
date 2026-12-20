import { fetchSteady } from './fetch';
import { donationLinks } from './funding';

const API = 'https://api.modrinth.com/v2';

/** Modrinth asks every client to name itself and where it can be reached. */
const AGENT = 'fatlard1993/ender-index (https://github.com/fatlard1993/ender-index)';

/** Modrinth allows 300 requests a minute; one every quarter second stays under it. */
const PAUSE = 250;

const PAGE = 100;

const get = async path => {
	const response = await fetchSteady(`${API}${path}`, { headers: { 'user-agent': AGENT, accept: 'application/json' } });

	if (!response.ok)
		throw Object.assign(new Error(`Modrinth ${response.status} for ${path}`), { status: response.status });

	return response.json();
};

const post = async (path, body) => {
	const response = await fetchSteady(`${API}${path}`, {
		method: 'POST',
		headers: { 'user-agent': AGENT, accept: 'application/json', 'content-type': 'application/json' },
		body: JSON.stringify(body),
	});

	if (!response.ok)
		throw Object.assign(new Error(`Modrinth ${response.status} for ${path}`), { status: response.status });

	return response.json();
};

/** The Modrinth project each of these files is, by its SHA-1: hash -> project id, for the files Modrinth has. */
export const projectsByHash = async hashes =>
	hashes.length === 0
		? new Map()
		: new Map(
				Object.entries(await post('/version_files', { hashes, algorithm: 'sha1' })).map(([hash, version]) => [
					hash.toLowerCase(),
					version.project_id,
				]),
			);

/** What Modrinth says of each of these projects: id -> { slug, title, source }, the source only when it links one. */
export const projectsById = async ids => {
	const described = new Map();

	for (let start = 0; start < ids.length; start += PAGE) {
		const asked = ids.slice(start, start + PAGE);

		for (const project of await get(`/projects?ids=${encodeURIComponent(JSON.stringify(asked))}`)) {
			described.set(project.id, {
				slug: project.slug,
				title: project.title,
				...(project.source_url ? { source: project.source_url } : {}),
			});
		}
	}

	return described;
};

const HOST_LINES = { 'github.com': '', 'codeberg.org': 'codeberg:', 'gitlab.com': 'gitlab:' };

/**
 * The repos.txt line a project's source link names, or undefined for a host the index does not crawl. A link into
 * the repository (a branch, a folder, GitLab's `/-/` pages) names the repository it is in.
 */
export const lineOf = url => {
	let parsed;

	try {
		parsed = new URL(url);
	} catch {
		return undefined;
	}

	const host = parsed.hostname.replace(/^www\./, '');

	if (!(host in HOST_LINES)) return undefined;

	const parts = parsed.pathname
		.split('/-/')[0]
		.split('/')
		.filter(Boolean)
		.map(part => part.replace(/\.git$/, ''));
	const path = host === 'gitlab.com' ? parts : parts.slice(0, 2);

	if (path.length < 2 || path.some(part => !/^[\w.-]+$/.test(part))) return undefined;

	return `${HOST_LINES[host]}${path.join('/')}`;
};

/** The member who owns a Modrinth project, when a person does rather than an organization. */
const ownerOf = members => members.find(member => member.accepted && member.role === 'Owner')?.user.id;

/**
 * Each line's donation links: its own project's, or when it gives none, those its owner gives on their other projects,
 * marked as from them. A project an organization owns stands for no one person.
 */
export const donationsOf = projects => {
	const byOwner = new Map();

	for (const { owner, links } of projects)
		if (owner && links.length > 0)
			byOwner.set(owner, [
				...(byOwner.get(owner) ?? []),
				...links.filter(link => !byOwner.get(owner)?.some(({ url }) => url === link.url)),
			]);

	const donations = new Map();

	for (const { line, owner, links } of projects) {
		if (!line) continue;
		if (links.length > 0) donations.set(line, links);
		else if (byOwner.has(owner))
			donations.set(
				line,
				byOwner.get(owner).map(link => ({ ...link, from: 'modrinth-author' })),
			);
	}

	return donations;
};

/** Modrinth's lines as their hosts now name them, by the renames the crawl found. */
export const renamedSources = ({ sources, ids, donations, published = new Map(), ...rest }, renamed) => ({
	...rest,
	sources: new Map([...sources].map(([slug, line]) => [slug, renamed(line)])),
	ids: new Map([...ids].map(([id, line]) => [id, renamed(line)])),
	donations: new Map([...donations].map(([line, links]) => [renamed(line), links])),
	published: new Map([...published].map(([line, release]) => [renamed(line), release])),
});

/** Where discovery keeps what Modrinth says each mod is published for, by the mod its project links as its source. */
export const MODRINTH_VERSIONS = 'modrinth-versions.json';

const LOADERS = new Set(['fabric', 'quilt', 'forge', 'neoforge']);

const RELEASE = /^\d+(?:\.\d+)+$/;

const newerRelease = (a, b) => {
	const [left, right] = [a, b].map(version => version.split('.').map(Number));

	for (let at = 0; at < Math.max(left.length, right.length); ++at)
		if ((left[at] ?? 0) !== (right[at] ?? 0)) return (left[at] ?? 0) - (right[at] ?? 0);

	return 0;
};

/**
 * What a project is published for on Modrinth: its slug, the newest game release it names, snapshots aside, and the
 * loaders the index knows; projects linking one source are one, newest and every loader of them. Undefined for none.
 */
export const publishedFor = projects => {
	const minecraft = projects
		.flatMap(project => project.game_versions ?? [])
		.filter(version => RELEASE.test(version))
		.toSorted((a, b) => newerRelease(b, a))[0];

	if (!minecraft) return undefined;

	return {
		slug: projects[0].slug,
		minecraft,
		loaders: [
			...new Set(projects.flatMap(project => project.loaders ?? []).filter(loader => LOADERS.has(loader))),
		].sort(),
	};
};

/**
 * Every Modrinth project of a type whose source is on a host the index crawls, by its slug and by its id, each to the
 * repos.txt line of its source, and the donation links each line's project, or its owner, gives; read page by page at
 * the pace Modrinth allows; and every project listed, with its source's line, its slug, downloads and author. Takes
 * about eight minutes for its mods.
 */
export const modrinthSources = async ({ type = 'mod', pause = PAUSE, pages = Infinity } = {}) => {
	const sources = new Map();
	const ids = new Map();
	const projects = [];
	const linking = new Map();
	const facets = encodeURIComponent(JSON.stringify([[`project_type:${type}`]]));

	for (let page = 0, total = Infinity; page * PAGE < total && page < pages; ++page) {
		const found = await get(`/search?facets=${facets}&limit=${PAGE}&offset=${page * PAGE}&index=newest`);

		total = found.total_hits;
		await Bun.sleep(pause);

		const asked = found.hits.map(hit => hit.project_id);
		const authors = new Map(found.hits.map(hit => [hit.project_id, hit.author]));

		if (asked.length === 0) break;

		const described = await get(`/projects?ids=${encodeURIComponent(JSON.stringify(asked))}`);

		await Bun.sleep(pause);

		const teams = described.filter(project => !project.organization).map(project => project.team);
		const owners = new Map(
			(teams.length > 0 ? await get(`/teams?ids=${encodeURIComponent(JSON.stringify(teams))}`) : [])
				.filter(members => members.length > 0)
				.map(members => [members[0].team_id, ownerOf(members)]),
		);

		for (const project of described) {
			const line = project.source_url && lineOf(project.source_url);

			if (line) {
				sources.set(project.slug, line);
				ids.set(project.id, line);
				linking.set(line, [...(linking.get(line) ?? []), project]);
			}

			projects.push({
				line,
				slug: project.slug,
				downloads: project.downloads,
				author: authors.get(project.id),
				owner: owners.get(project.team),
				links: donationLinks((project.donation_urls ?? []).map(donation => donation.url)),
			});
		}

		await Bun.sleep(pause);
	}

	return {
		sources,
		ids,
		donations: donationsOf(projects),
		published: new Map(
			[...linking].map(([line, linked]) => [line, publishedFor(linked)]).filter(([, release]) => release !== undefined),
		),
		listed: projects.map(({ line, slug, downloads, author }) => ({ line, slug, downloads, author })),
	};
};

let nextAsk = 0;

/** Waits its turn, so the crawl's questions keep to Modrinth's pace however many are asked at once. */
const paced = async pause => {
	const at = Math.max(Date.now(), nextAsk);

	nextAsk = at + pause;
	await Bun.sleep(at - Date.now());
};

/** Each of these projects as Modrinth describes it, asked by slug: slug -> project, for those Modrinth has. */
export const projectsBySlug = async (slugs, { pause = PAUSE } = {}) => {
	const found = new Map();

	for (let start = 0; start < slugs.length; start += PAGE) {
		await paced(pause);

		const asked = encodeURIComponent(JSON.stringify(slugs.slice(start, start + PAGE)));

		for (const project of await get(`/projects?ids=${asked}`)) found.set(project.slug, project);
	}

	return found;
};

/** A project's versions, newest first. */
export const versionsOf = async (slug, { pause = PAUSE } = {}) => {
	await paced(pause);

	return get(`/project/${encodeURIComponent(slug)}/version`);
};
