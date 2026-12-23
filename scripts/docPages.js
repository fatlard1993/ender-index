import { Marked } from 'marked';

import { HOSTS } from 'ender-launcher/rank';

import { attribute, text } from '../client/markup';
import { anchorOf, docRoute, linkedRepository, withoutFrontMatter } from '../client/repoDocs';
import { hrefOf } from '../client/route';
import { collectionKey, modPath, readmeLink, readmeSources, readmeUrl, titleOf } from '../client/search';
import { readmeSummary } from '../src/summary';

const LEADS_AWAY = /^(https?:|mailto:)/i;

/** Where a document's link goes from its page here: to the index's own page for what it names, else where it led. */
const leadsTo = (href, { entry, route, paths, listed, page }) => {
	if (href.startsWith('#')) return `${hrefOf(route)}${href}`;

	const address = readmeLink(href, page);
	const linked = linkedRepository(address);

	if (linked) {
		const mod = listed.get(collectionKey(linked).toLowerCase());
		const own = mod === entry || collectionKey(linked).toLowerCase() === collectionKey(entry).toLowerCase();

		if (own && !linked.path && !/\/blob\//.test(address)) return address;
		if (own ? !linked.path || paths.has(linked.path) : mod)
			return `${hrefOf(linked.path ? docRoute(mod ?? entry, linked.path) : modPath(mod ?? entry))}${linked.hash}`;
	}

	return LEADS_AWAY.test(address) ? address : undefined;
};

/**
 * A document in plain HTML, for a reader that runs no script. It is anyone's markdown on the index's own page, and no
 * browser's parser is here to sanitize it: so HTML in it is dropped to its words, what is written is only what markdown
 * makes, and a link or a picture is kept only at a web address.
 */
export const plainDocument = (entry, { path, text: markdown }, options) => {
	const sources = readmeSources(entry, path);
	const at = { entry, route: docRoute(entry, path), page: sources.page, ...options };
	const used = new Map();
	const marked = new Marked({
		gfm: true,
		renderer: {
			html: ({ text: html }) => text(html.replaceAll(/<!--[\s\S]*?-->|<[^>]*>/g, ' ')),
			heading({ tokens, depth }) {
				const inner = this.parser.parseInline(tokens);
				const anchor = anchorOf(inner.replaceAll(/<[^>]*>/g, '').replaceAll(/&[^;\s]+;/g, ''));
				const before = used.get(anchor) ?? 0;

				used.set(anchor, before + 1);

				return `<h${depth} id="${attribute(anchor)}${before > 0 ? `-${before}` : ''}">${inner}</h${depth}>`;
			},
			link({ href, tokens }) {
				const inner = this.parser.parseInline(tokens);
				const to = leadsTo(href, at);

				return to === undefined ? inner : `<a href="${attribute(to)}">${inner}</a>`;
			},
			image({ href, text: alt }) {
				const src = readmeUrl(href, sources.raw);

				return /^https:/i.test(src)
					? `<img src="${attribute(src)}" alt="${attribute(alt)}" loading="lazy" />`
					: text(alt);
			},
		},
	});

	return marked.parse(withoutFrontMatter(markdown));
};

const linkTo = (entry, { path, title }) =>
	`<li><a href="${attribute(hrefOf(docRoute(entry, path)))}">${text(title)}</a></li>`;

/** A mod's documents with pages here, as its own page links them; nothing for none. */
export const docLinksOf = (entry, docs) =>
	docs.length === 0
		? ''
		: `<h2>${text(`${titleOf(entry)} docs`)}</h2><ul>${docs.map(doc => linkTo(entry, doc)).join('')}</ul>`;

/** The page of one of a mod's documents in plain HTML: its words, whose they are, and the mod's other documents. */
export const plainDocPage = (entry, doc, docs, listed) => {
	const host = HOSTS[entry.host ?? 'github'];
	const source = readmeSources(entry, null).page(doc.path, { root: true });
	const paths = new Set(docs.map(({ path }) => path));

	return [
		`<p><a href="${attribute(hrefOf(modPath(entry)))}">${text(titleOf(entry))}</a> docs</p>`,
		`<article>${plainDocument(entry, doc, { paths, listed })}</article>`,
		`<p>By ${text(entry.repo.split('/')[0])}, under its license, ${text(entry.license)}: <a href="${attribute(source)}">${text(`${doc.path} on ${host}`)}</a></p>`,
		docLinksOf(
			entry,
			docs.filter(({ path }) => path !== doc.path),
		),
	].join('');
};

/** A document's description: its first paragraph of prose, or whose document it is. */
export const docDescription = (entry, { title, text: markdown }) =>
	readmeSummary(withoutFrontMatter(markdown)) ?? `${title}, from the documents of ${titleOf(entry)}, a Minecraft mod.`;
