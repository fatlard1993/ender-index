/**
 * Where the site's pages are: under the page's base, which is /ender-index/ on GitHub Pages and / where ender web
 * serves it. A page is a path, not a fragment, so a link to a mod reaches a page of its own that a chat's preview can
 * read.
 */
export const basePath = (base = document.baseURI) => new URL(base).pathname;

/** The page a location names, as the router's routes spell it, a leading slash and no base. */
export const routeOf = ({ pathname }, base = basePath()) =>
	`/${(pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\/+/, '')).replace(/\.html$/, '')}`.replace(
		/^\/index$/,
		'/',
	);

/** An address for a route, keeping this search: going from page to page carries the search and its versions along. */
export const addressOf = (route, search = location.search, base = basePath()) =>
	`${base}${route.replace(/^\/+/, '')}${search}`;

/** The route a link of the old kind names, #/mod/..., which an address shared before pages were paths still holds. */
export const hashRoute = hash => (hash.startsWith('#/') ? hash.slice(1).replace(/\?.*$/, '') : undefined);

/** Show a route, or a place on it, as a new step back can return from, or in place of the step it is asked from. */
export const navigate = (route, { hash = '', replace = false } = {}) => {
	history[replace ? 'replaceState' : 'pushState'](null, '', `${addressOf(route)}${hash}`);
	dispatchEvent(new PopStateEvent('popstate'));
};

/**
 * Whether a press on this link is the page's to follow: one to another of this site's pages that asks nothing a
 * browser has to do itself, and keeps the search, as a link naming none does. A link naming another search loads the
 * page anew, and one to a place on this page is the browser's.
 */
export const followsHere = (event, anchor, { origin, search } = location, base = basePath()) => {
	if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
		return false;
	if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return false;
	if (anchor.getAttribute('href').startsWith('#')) return false;

	const url = new URL(anchor.href);

	if (url.origin !== origin || !url.pathname.startsWith(base)) return false;

	return !anchor.getAttribute('href').includes('?') || url.search === search;
};

/** Follow presses on the site's links here, without loading the page again. */
export const followLinks = () =>
	document.addEventListener('click', event => {
		const anchor = event.target.closest?.('a[href]');

		if (!anchor || !followsHere(event, anchor)) return;

		event.preventDefault();

		const url = new URL(anchor.href);

		navigate(routeOf(url), { hash: url.hash });
	});

/** Every page of the site by name: the router, the bar's places and every link to a page build from these. */
export const ROUTES = Object.freeze({
	mods: '/',
	packs: '/packs',
	pack: '/pack/:host/:owner/:name',
	get: '/get',
	join: '/join',
	authors: '/authors',
	authorsPart: '/authors/:part',
	findings: '/findings',
	findingsPart: '/findings/:part',
	instances: '/instances',
	settings: '/settings',
	mine: '/mine',
	mod: '/mod/:host/:owner/:name',
});

/** The route of a named page, its parameters filled in as given: encoding one is the caller's to do. */
export const routeTo = (name, params = {}) => ROUTES[name].replaceAll(/:(\w+)/g, (_, key) => params[key]);

/** A link to a route, relative to the base, so it reaches the same page on GitHub Pages and from ender web. */
export const hrefOf = route => `.${route}`;

const MOD_ROUTE = /^(\/mod\/[^/]+\/[^/]+\/[^/]+)(?:\/(.*))?$/;

/** A route under a mod's own: the mod's, and what follows it, which names one of its documents; undefined elsewhere. */
export const underMod = route => {
	const [, mod, rest] = route.match(MOD_ROUTE) ?? [];

	return mod && { mod, ...(rest ? { doc: rest } : {}) };
};
