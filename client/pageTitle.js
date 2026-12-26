import { listed, loaderNames, newestVersion, publishedNewer } from './modSummary';
import { titleOf } from './search';

/** What a page is called where a browser's tab and a search result show it: its name, its kind, then the site. */
export const pageTitle = (...parts) => [...parts.filter(Boolean), 'ender index'].join(' - ');

export const HOME_TITLE = 'Search Minecraft mods and modpacks';

/** The site's places by the title their tabs and their built pages both take. */
export const PACKS_TITLE = 'Minecraft modpacks';

export const GET_TITLE = 'Get ender';

export const AUTHORS_TITLE = 'For mod authors';

export const FINDINGS_TITLE = 'What findings mean';

/** An invite's title, the same for every pack, since the build cannot know which pack a link will name. */
export const JOIN_TITLE = 'An invite to play a Minecraft modpack';

export const MOD_KIND = 'Minecraft mod';

export const PACK_KIND = 'Minecraft modpack';

/** How long a title a search result shows before it cuts it; the site's name after it is the part to lose. */
export const TITLE_SHOWN = 60;

/** Whether the index read a jar its author published, and so has a scan of what its code can reach to show. */
export const scanned = entry => !entry.fromSource && Array.isArray(entry.latest?.capabilities);

/**
 * A scanned mod's title, asking what its page answers as a search asks it, whether it is safe, then what it runs on,
 * its newest version left out where Modrinth has newer builds than the jars it read, in the longest form a search
 * result shows whole; undefined for a mod with no scan, which keeps its own name.
 */
export const modHeadline = (entry, name = titleOf(entry)) => {
	if (!scanned(entry)) return undefined;

	const loaders = listed(loaderNames(entry.targets ?? []));
	const newest = newestVersion(entry.targets ?? []);
	const outdated = publishedNewer(entry) !== undefined;
	const runsOn = loaders && newest && !outdated;

	return [
		...(runsOn
			? [
					`Is ${name} safe? Jar scan, ${loaders}, up to Minecraft ${newest}`,
					`Is ${name} safe? Jar scan, ${loaders} up to ${newest}`,
				]
			: []),
		...(loaders && outdated ? [`Is ${name} safe? Jar scan, ${loaders} versions`] : []),
		...(loaders ? [`Is ${name} safe? Jar scan and versions`] : []),
		`Is ${name} safe? Jar scan`,
		`Is ${name} safe?`,
	].find(form => form.length <= TITLE_SHOWN);
};

/**
 * A pack's title, naming it the list of its mods its page is, in the longest form a search result shows whole;
 * undefined for a pack with no mods to list, or a name too long for any, which keep their own name.
 */
export const packTitle = pack => {
	if (!(pack.count > 0)) return undefined;

	return [`${pack.name} mod list: every mod in it, A to Z`, `${pack.name} mod list`].find(
		form => form.length <= TITLE_SHOWN,
	);
};

/**
 * A mod's name as its page's title calls it: with its owner where a mod with more stars has its name, or with its
 * repository where its owner has two of that name.
 */
export const pageName = (entry, { namesake = false } = {}) => {
	if (namesake === 'repository') return `${titleOf(entry)} (${entry.repo})`;

	return namesake ? `${titleOf(entry)} by ${entry.repo.split('/')[0]}` : titleOf(entry);
};

/** A mod page's title and kind, as pageTitle takes them: its headline alone, else its name as a Minecraft mod. */
export const modNaming = (entry, naming) => {
	const name = pageName(entry, naming);
	const headline = modHeadline(entry, name);

	return headline ? { title: headline } : { title: name, kind: MOD_KIND };
};

/** A pack page's title and kind, as pageTitle takes them: the list of its mods alone, else its name as a modpack. */
export const packNaming = pack => {
	const title = packTitle(pack);

	return title ? { title } : { title: pack.name, kind: PACK_KIND };
};

/** A mod's or pack's title on the card a chat shows of its link: its name and what it is, asking nothing. */
export const cardTitle = (name, kind) => `${name} - ${kind}`;

/** The title and kind of a page of a mod's documents, as pageTitle takes them: the document, then whose it is. */
export const docNaming = (entry, title) => ({ title, kind: `${titleOf(entry)} docs` });
