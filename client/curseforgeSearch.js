import { ESTABLISHED } from 'ender-launcher/rank';

import { elsewhereCard } from './elsewhere';
import { LOADERS } from './search';

/** A public mirror of CurseForge's projects, which answers a browser without a key, one project by its slug. */
const WIDGET = 'https://api.cfwidget.com/minecraft/mc-mods';

/** The most words a search can have and still be taken for a mod's name. */
const NAME_WORDS = 6;

/** How CurseForge's files name each loader among their versions. */
const LOADER_TAGS = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };

/** The slug a search would be if it named a mod: `nature's compass` is `natures-compass`. Undefined for a sentence. */
export const slugOf = query => {
	const words = query
		.toLowerCase()
		.replaceAll("'", '')
		.split(/[^a-z\d]+/)
		.filter(Boolean);

	return words.length > 0 && words.length <= NAME_WORDS ? words.join('-') : undefined;
};

const answers = new Map();

/**
 * The CurseForge mod a search names by its slug, or undefined when CurseForge has none: CurseForge publishes no search
 * a browser can ask, so only a name spelled as its slug is found. Each slug is asked once for the page's life; one the
 * mirror is still building, or that fails, is asked again next time.
 */
export const curseforgeNamed = (query, { ask = fetch } = {}) => {
	const slug = slugOf(query);

	if (slug === undefined) return Promise.resolve(undefined);

	if (!answers.has(slug)) {
		const answer = Promise.resolve()
			.then(() => ask(`${WIDGET}/${slug}`))
			.then(async response => {
				if (response.status === 404) return undefined;
				if (response.status === 202) throw new Error('the mirror is still building it');
				if (!response.ok) throw new Error(`CurseForge's mirror answered ${response.status}`);

				return response.json();
			});

		answer.catch(() => answers.delete(slug));
		answers.set(slug, answer);
	}

	return answers.get(slug);
};

/** Whether one of a project's files is for the game version and loader asked for, a quilt instance taking fabric's. */
export const fitsAsked = (project, { minecraft, loader }) => {
	const tags = { quilt: ['Quilt', 'Fabric'] }[loader] ?? (loader ? [LOADER_TAGS[loader]] : []);

	return (project.files ?? []).some(
		file =>
			(!minecraft || file.versions?.includes(minecraft)) &&
			(tags.length === 0 || tags.some(tag => file.versions?.includes(tag))),
	);
};

const flat = text =>
	(text ?? '')
		.toLowerCase()
		.replaceAll(/\(.*?\)/g, '')
		.replaceAll(/[^a-z\d]/g, '');

const slugIn = project => project.urls?.curseforge?.split('/').pop();

/**
 * The mod ids and names established repositories in a listing declare, as flat as `flat` makes a project's. One is
 * established by its stars, or by mods in the index needing it: the index resolves what they need to it, so it is the
 * mod that id names here however few have starred it.
 */
export const establishedNames = entries =>
	new Set(
		entries
			.filter(entry => (entry.stars ?? 0) >= ESTABLISHED || (entry.usedBy ?? 0) > 0)
			.flatMap(entry => (entry.latest?.mods ?? []).flatMap(mod => [flat(mod.id), flat(mod.name)]))
			.filter(Boolean),
	);

/**
 * Whether a CurseForge project is a mod already shown: one an established repository in the index declares by its id
 * or name, which the index shows from its source, or one Modrinth found too, whose card says more.
 */
export const shownAlready = (project, established, modrinthHits = []) => {
	const names = [flat(slugIn(project)), flat(project.title)].filter(Boolean);
	const onModrinth = new Set(modrinthHits.flatMap(hit => [flat(hit.slug), flat(hit.title)]));

	return names.some(name => established.has(name) || onModrinth.has(name));
};

/**
 * A project as an entry the index's ranking reads, as a Modrinth hit is: its slug as its id, its title as its name, and
 * no stars or release to be ordered by among matches as good.
 */
export const asEntry = (project, { loader } = {}) => ({
	host: 'curseforge',
	repo: `curseforge/${slugIn(project)}`,
	description: project.summary,
	latest: { mods: [{ id: slugIn(project), name: project.title }] },
	targets: [{ loader }],
	curseforgeProject: project,
});

const byVersion = (a, b) => {
	const [x, y] = [a, b].map(version => version.split('.').map(Number));

	for (let at = 0; at < Math.max(x.length, y.length); ++at)
		if ((x[at] ?? 0) !== (y[at] ?? 0)) return (x[at] ?? 0) - (y[at] ?? 0);

	return 0;
};

/** A project as the card for a mod found elsewhere shows it. */
export const curseforgeCard = project => {
	const tags = new Set((project.files ?? []).flatMap(file => file.versions ?? []));

	return elsewhereCard({
		site: 'CurseForge',
		page: project.urls?.curseforge,
		title: project.title,
		description: project.summary,
		icon: project.thumbnail,
		downloads: project.downloads?.total,
		author: project.members?.[0]?.username,
		loaders: Object.entries(LOADER_TAGS)
			.filter(([, tag]) => tags.has(tag))
			.map(([loader]) => LOADERS[loader]),
		versions: Object.keys(project.versions ?? {})
			.filter(version => /^\d+(\.\d+)*$/.test(version))
			.toSorted(byVersion),
		spec: `cf:${slugIn(project)}`,
	});
};
