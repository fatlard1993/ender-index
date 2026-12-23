import { docAt, docRoute, docsOf, linkedRepository } from './repoDocs';
import { HEADING_PREFIX } from './readmeProse';
import { hrefOf } from './route';
import { modPath, readmeSources } from './search';

/** The most owners a page asks after for its links: a list of hundreds of mods is left leading to their hosts. */
export const OWNERS_ASKED = 24;

const ownerOfRepo = ({ host, repo }) => `${host}:${repo.split('/')[0].toLowerCase()}`;

/** A document of the mod's own a link leads to, `''` for its readme, or undefined for anything else. */
const ownDocument = (entry, readme, href) => {
	const top = readmeSources(entry, null).page('', { root: true });

	if (!href.startsWith(top)) return undefined;

	const path = docAt(href.slice(top.length).replace(/[?#].*$/, ''));

	// docAt names a file by an address with no extension; a link is to the file itself
	if (path === undefined || !decodeURI(href.replace(/[?#].*$/, '')).endsWith(path)) return undefined;
	if (path === (readme ?? 'README.md')) return '';

	return docsOf([path], null).length > 0 ? path : undefined;
};

const leadHere = (anchor, route, hash = '') => {
	anchor.setAttribute('href', `${hrefOf(route)}${hash}`);
	anchor.removeAttribute('target');
	anchor.removeAttribute('rel');
};

/**
 * Lead a readme's or a document's links to the index's own pages wherever it has one: a heading on this page, another
 * of the mod's documents, and another mod the index lists, at the document the link names. Everything else is left as
 * it was, and so is a link to a mod until the index is known to list it.
 * @param {Element} content - The rendered markup
 * @param {object} options - Where it is
 * @param {object} options.entry - The mod it belongs to
 * @param {string|null} [options.readme] - The path of the mod's readme
 * @param {string} options.route - The route of the page it is on
 * @param {Function} options.modsOf - The mods the index lists of an owner, by `host:owner`
 * @returns {Promise<void>} Done once every link that will lead here does
 */
export const leadLinksHere = async (content, { entry, readme, route, modsOf }) => {
	const elsewhere = new Map();

	for (const anchor of content.querySelectorAll('a[href]')) {
		const href = anchor.getAttribute('href');

		if (href.startsWith(`#${HEADING_PREFIX}`)) {
			leadHere(anchor, route, `#${encodeURIComponent(href.slice(HEADING_PREFIX.length + 1))}`);
			continue;
		}

		const own = ownDocument(entry, readme, href);

		if (own !== undefined) {
			leadHere(anchor, own === '' ? modPath(entry) : docRoute(entry, own), new URL(href).hash);
			continue;
		}

		const linked = linkedRepository(href);

		if (!linked) continue;

		if (linked.host === (entry.host ?? 'github') && linked.repo.toLowerCase() === entry.repo.toLowerCase()) {
			// Its own repository by its full address: a document is here, and the repository itself is what is meant
			if (linked.path) leadHere(anchor, docRoute(entry, linked.path), linked.hash);
			continue;
		}

		const owner = ownerOfRepo(linked);

		if (!elsewhere.has(owner)) elsewhere.set(owner, []);
		elsewhere.get(owner).push({ anchor, linked });
	}

	await Promise.all(
		[...elsewhere].slice(0, OWNERS_ASKED).map(async ([owner, links]) => {
			const mods = new Map((await modsOf(owner)).map(mod => [mod.repo.toLowerCase(), mod]));

			for (const { anchor, linked } of links) {
				const mod = mods.get(linked.repo.toLowerCase());

				if (mod) leadHere(anchor, linked.path ? docRoute(mod, linked.path) : modPath(mod), linked.hash);
			}
		}),
	);
};
