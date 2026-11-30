import { fetchSteady } from './fetch';

const API = 'https://api.curseforge.com/v1';

const PAGE = 100;

/**
 * What CurseForge says of each of these projects, by its numeric id: id -> { title, summary, icon, source }, each only
 * when CurseForge says it. CurseForge's API answers only a client with a key, so with no CURSEFORGE_API_KEY set this
 * asks nothing and answers an empty map.
 */
export const projectsById = async (ids, { key = process.env.CURSEFORGE_API_KEY, fetching = fetchSteady } = {}) => {
	const described = new Map();
	const numbered = [...new Set(ids)].filter(id => /^\d+$/.test(id));

	if (!key) return described;

	for (let start = 0; start < numbered.length; start += PAGE) {
		const response = await fetching(`${API}/mods`, {
			method: 'POST',
			headers: { 'x-api-key': key, accept: 'application/json', 'content-type': 'application/json' },
			body: JSON.stringify({ modIds: numbered.slice(start, start + PAGE).map(Number) }),
		});

		if (!response.ok) throw new Error(`CurseForge ${response.status} for /mods`);

		for (const project of (await response.json()).data ?? []) {
			described.set(String(project.id), {
				...(project.name ? { title: project.name } : {}),
				...(project.summary ? { summary: project.summary } : {}),
				...(project.logo?.thumbnailUrl ? { icon: project.logo.thumbnailUrl } : {}),
				...(project.links?.sourceUrl ? { source: project.links.sourceUrl } : {}),
			});
		}
	}

	return described;
};
