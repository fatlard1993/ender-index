/** What a page is called where a browser's tab and a search result show it: its name, its kind, then the site. */
export const pageTitle = (...parts) => [...parts.filter(Boolean), 'ender index'].join(' - ');

export const HOME_TITLE = 'Search Minecraft mods and modpacks';

export const MOD_KIND = 'Minecraft mod';

export const PACK_KIND = 'Minecraft modpack';
