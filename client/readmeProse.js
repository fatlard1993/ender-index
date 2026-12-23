import { styled } from '@vanilla-bean/components';
import DOMPurify from 'dompurify';
import { marked } from 'marked';

import { BADGE_FILE } from './badge';
import { anchorOf, withoutFrontMatter } from './repoDocs';
import { readmeLink, readmeUrl, titleOf } from './search';

/** A readme as its host would show it, kept to this column: wide images and tables scale or scroll, never the page. */
export const Prose = styled.Component(
	({ colors, radius, space }) => `
		line-height: 1.55;
		overflow-wrap: anywhere;

		& img, & video {
			max-width: 100%;
			height: auto;
		}

		& h1, & h2, & h3 {
			border-bottom: 1px solid ${colors.border};
			padding-bottom: ${space.xs};
		}

		& pre {
			background: ${colors.overlay};
			border-radius: ${radius.sm};
			padding: ${space.md};
			overflow-x: auto;
		}

		& code {
			background: ${colors.overlay};
			border-radius: ${radius.sm};
			padding: 0 ${space.xs};
		}

		& pre code {
			padding: 0;
			background: none;
		}

		& table {
			display: block;
			overflow-x: auto;
			border-collapse: collapse;
		}

		/* A cell is as wide as its longest word: broken anywhere, a short column is squashed to a few letters */
		& th, & td {
			overflow-wrap: normal;
			border: 1px solid ${colors.border};
			padding: ${space.xs} ${space.sm};
		}

		& blockquote {
			margin: 0;
			padding-left: ${space.md};
			border-left: 3px solid ${colors.border};
			color: ${colors.muted};
		}

		& a {
			color: ${colors.accent};
		}
	`,
);

/** Before every id a readme brings, so none of them is taken for one of the page's own. */
export const HEADING_PREFIX = 'readme-';

/** A heading's id as its host gives it, each repeat of one numbered as GitHub numbers it. */
const headingIds = content => {
	const used = new Map();

	for (const heading of content.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
		const anchor = anchorOf(heading.textContent);
		const before = used.get(anchor) ?? 0;

		used.set(anchor, before + 1);
		if (!heading.id) heading.id = `${HEADING_PREFIX}${anchor}${before > 0 ? `-${before}` : ''}`;
	}
};

const decoded = text => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
};

/** A form in a readme would post from this page's origin, which under ender web is the origin its api trusts. */
const FORM_TAGS = ['form', 'input', 'button', 'select', 'textarea', 'option'];

const plainName = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The names a readme's title would give a mod: its title, its repository's name, and each of its jars' mods. */
export const readmeNames = entry => [
	titleOf(entry),
	entry.repo.split('/').at(-1),
	...(entry.latest?.mods ?? []).map(mod => mod.name).filter(Boolean),
];

/**
 * A readme as its page shows it, without what the page says already: a top heading naming the mod, and the badge
 * linking to the page itself, which an author's readme carries for its readers elsewhere.
 */
const withoutOwnParts = (html, names, root) => {
	const own = new Set(names.map(plainName));
	const template = root.document.createElement('template');

	template.innerHTML = html;
	headingIds(template.content);
	for (const heading of template.content.querySelectorAll('h1'))
		if (own.has(plainName(heading.textContent))) heading.remove();
	for (const badge of template.content.querySelectorAll(`img[src$="/ender-index/${BADGE_FILE}"]`)) {
		const link = badge.closest('a') ?? badge;
		const holder = link.parentElement;

		link.remove();
		if (holder?.tagName === 'P' && holder.textContent.trim() === '' && !holder.querySelector('img')) holder.remove();
	}

	return template.innerHTML;
};

/**
 * A readme as safe markup: it is anyone's HTML, so it is sanitized before it is shown, links leave in a new tab, and
 * every relative image and link is pointed back at its repository. What the page says already, its title and the
 * badge linking to it, is left out.
 * @param {string} markdown - The readme
 * @param {object} sources - Where its relative images (`raw`) and links (`page`) point
 * @param {Window} [root] - The window whose HTML parser sanitizes it: the page's own, unless a test gives another
 * @param {string[]} [names] - The mod's own names, so a top heading naming it is left to the page's title
 * @returns {string} The safe markup
 */
export const renderReadme = (markdown, sources, root = window, names = []) => {
	const purify = DOMPurify(root);

	purify.addHook('afterSanitizeAttributes', node => {
		if (node.hasAttribute('src')) node.setAttribute('src', readmeUrl(node.getAttribute('src'), sources.raw));

		if (node.id) node.id = `${HEADING_PREFIX}${node.id}`;

		if (node.tagName === 'IMG') node.setAttribute('loading', 'lazy');

		if (node.tagName === 'A' && node.hasAttribute('href')) {
			const href = node.getAttribute('href');

			if (href.startsWith('#')) node.setAttribute('href', `#${HEADING_PREFIX}${decoded(href.slice(1))}`);
			else {
				node.setAttribute('href', readmeLink(href, sources.page));
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer');
			}
		}
	});

	return withoutOwnParts(
		purify.sanitize(marked.parse(withoutFrontMatter(markdown), { gfm: true }), {
			ADD_ATTR: ['target'],
			FORBID_TAGS: FORM_TAGS,
		}),
		names,
		root,
	);
};

/** The heading of rendered markup an address's fragment names, as its host spells it; undefined for none. */
export const headingAt = (content, hash) =>
	hash.length > 1
		? (content.querySelector(`[id="${CSS.escape(`${HEADING_PREFIX}${decoded(hash.slice(1))}`)}"]`) ?? undefined)
		: undefined;
