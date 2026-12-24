import { Component, Link, styled, theme } from '@vanilla-bean/components';

import { Prose } from './readmeProse';
import { lightbox, plainClick } from './ui';

/** A section the build writes in its plain HTML too, drawn as it stands there: a search engine reads both. */
export const written = markup => {
	if (markup === '') return [];

	const prose = new Prose();

	prose.elem.innerHTML = markup;

	return [prose];
};

/**
 * The first screen of a mod or a pack. Wide, its picture and its readme fill the left, with what a visitor came to do or
 * ask beside them; narrow, one column, where getting it and the answer come before a readme of any length.
 */
export const Front = styled.Component(
	({ space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.lg};
		padding-top: ${space.md};

		& > .main, & > .aside {
			display: contents;
		}

		& .picture { order: 1; }
		& .get { order: 2; }
		& .answer { order: 3; }
		& .readme { order: 4; }
		& .more { order: 5; }

		& .picture:empty, & .answer:empty {
			display: none;
		}

		& .readme, & .get, & .answer, & .more {
			min-width: 0;
		}

		& h2:first-child, & .readme > div > :first-child {
			margin-top: 0;
		}

		& .aside h2 {
			font-size: 1.1em;
		}

		@media (min-width: 900px) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 320px;
			gap: ${space.xl};
			align-items: start;

			& > .main, & > .aside {
				display: flex;
				flex-direction: column;
				gap: ${space.lg};
				min-width: 0;
			}

			/* With little to read, what the page has to say beside it stands under it, across the page */
			&.brief {
				grid-template-columns: minmax(0, 1fr);
				gap: ${space.lg};
			}

			&.brief > .aside {
				display: grid;
				grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
				gap: ${space.lg} ${space.xl};
				align-items: start;
			}

			&.brief .answer:not(:empty) ~ .more {
				grid-column: 1 / -1;
			}
		}
	`,
);

/** How many pictures are tried before a page goes without a large one. */
const LEADS_TRIED = 4;

/** The tallest shape a large picture is given, as its width over its height. */
const SQUAREST = 1.6;

/** How long a picture's host is given to begin sending it, in milliseconds. */
const PICTURE_GIVEN = 6000;

/** Whether a picture is worth the top of a page: neither an icon nor a row of badges, and enough of it to stand large. */
export const leads = ({ naturalWidth: width, naturalHeight: height }) =>
	width >= 400 && height >= 150 && width / height <= 8 && !(width <= 512 && width / height < 1.2);

/**
 * The large picture at the top of a mod's or a pack's page: the first of `urls` worth it, opening large among all of them. Its
 * room is kept while it loads, so the readme under it does not jump, and given up when none is worth it.
 * @param {string} title - Its name
 * @param {string[]} urls - Its pictures, its readme's first
 * @param {Function} chosen - Hears the address of the one shown, or nothing once none is left to show
 * @returns {Component[]} The picture, or nothing where there is none to try
 */
export const leadPicture = (title, urls, chosen) => {
	if (urls.length === 0) {
		chosen();

		return [];
	}

	const image = new Component({
		tag: 'img',
		attributes: { alt: `A picture of ${title}`, referrerpolicy: 'no-referrer' },
		style: { width: '100%', height: '100%', objectFit: 'contain', display: 'block' },
	});
	const link = new Link({
		target: '_blank',
		attributes: { rel: 'noopener noreferrer' },
		tooltip: false,
		style: {
			display: 'block',
			aspectRatio: '16 / 9',
			borderRadius: theme.radius.md,
			overflow: 'hidden',
			background: theme.colors.overlay,
		},
		append: image,
	});
	const waiting = urls.slice(0, LEADS_TRIED);
	let given;
	const next = () => {
		clearTimeout(given);

		const url = waiting.shift();

		if (url === undefined) {
			link.elem.remove();

			return chosen();
		}

		// A host that has sent nothing of a picture by then is not going to; one that is only slow has sent its size
		given = setTimeout(() => image.elem.naturalWidth === 0 && next(), PICTURE_GIVEN);

		link.elem.href = url;
		image.elem.src = url;
	};

	image.elem.addEventListener('error', next);
	image.elem.addEventListener('load', () => {
		clearTimeout(given);
		if (!leads(image.elem)) return next();

		const shape = image.elem.naturalWidth / image.elem.naturalHeight;

		// No taller than leaves the readme's first words on a wide screen: one near that shape is cut to it, one far
		// from it stands whole within it, and either opens whole
		link.elem.style.aspectRatio = String(Math.max(shape, SQUAREST));
		image.elem.style.objectFit = shape >= 1.2 ? 'cover' : 'contain';
		chosen(link.elem.href);
	});
	link.onPointerPress(event => {
		if (!plainClick(event)) return;

		event.preventDefault();
		lightbox(
			title,
			urls.map(url => ({ url })),
			Math.max(urls.map(url => new URL(url, document.baseURI).href).indexOf(link.elem.href), 0),
		);
	});
	next();

	return [link];
};

/** How far into a readme a picture still opens it, in characters: past it, the words around it speak of it. */
const OPENING = 600;

/** A readme shorter than this, in characters, and with no picture, leaves its side of a wide page all but empty. */
export const LITTLE = 400;

/** The pictures that may lead a page: none its readme makes a link elsewhere, as an advert or a sponsor's is. */
export const mayLead = (urls, prose) => {
	const adverts = new Set(
		[...prose.querySelectorAll('a[href] img')]
			.filter(image => image.closest('a').href !== image.src)
			.map(image => image.src),
	);

	return urls.filter(url => !adverts.has(url));
};

/** Take the picture now at the top of the page out of the readme it opens, where it stands in a block of its own. */
export const liftPicture = (prose, url) => {
	const image = [...prose.querySelectorAll('img')].find(found => found.src === url);
	const block = image?.closest('p, div, center, figure');

	if (!block || block === prose || block.textContent.trim() !== '' || block.querySelectorAll('img').length > 1) return;

	const before = document.createRange();

	before.setStart(prose, 0);
	before.setEndBefore(block);
	if (before.toString().trim().length <= OPENING) block.remove();
};
