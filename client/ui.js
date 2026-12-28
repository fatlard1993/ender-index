import {
	Card,
	Code,
	Component,
	Dialog,
	Link,
	Tabs,
	Toolbar,
	TooltipWrapper,
	styled,
	theme,
} from '@vanilla-bean/components';

import icon from 'ender-launcher/icon.svg' with { type: 'text' };
import { systemOf } from './getEnder';
import { local, updateReady } from './local';
import { TILES } from './pageData';
import { REPOSITORY, aboutOf, modPath, pictureUrl, readmeSources, titleOf } from './search';
import { ROUTES, hrefOf, routeTo } from './route';
import { BRAND } from './brands';

export const count = number => number.toLocaleString('en-US');

export const date = iso => (iso ? new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '');

export const Stack = styled.Component(
	({ space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.md};
	`,
);

export const Row = styled.Component(
	({ space }) => `
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: ${space.sm};
	`,
);

export const Meta = styled.Component(
	({ colors, fontSize }) => `
		color: ${colors.muted};
		font-size: ${fontSize.sm};
	`,
);

export const Title = styled.Component(
	({ fontSize }) => `
		font-weight: bold;
		font-size: ${fontSize.lg};
	`,
);

export const Chip = styled(
	TooltipWrapper,
	({ colors, fontSize, radius, space }) => `
		border: 1px solid ${colors.border};
		border-radius: ${radius.pill};
		padding: 0 ${space.sm};
		font-size: ${fontSize.sm};

		&.finding {
			border-color: ${colors.alpha(colors.warning, 0.6)};
			color: ${colors.warning};
		}

		&.modrinth {
			border-color: ${colors.alpha(BRAND.modrinth, 0.6)};
			color: ${BRAND.modrinth};
		}

		&.curseforge {
			border-color: ${colors.alpha(BRAND.curseforge, 0.6)};
			color: ${BRAND.curseforge};
		}

		&.common {
			border-color: ${colors.border};
			color: ${colors.muted};
		}

		&.notable {
			border-color: ${colors.alpha(colors.warning, 0.6)};
			color: ${colors.warning};
		}

		&.unusual {
			border-color: ${colors.alpha(colors.danger, 0.7)};
			color: ${colors.danger};
		}

		&.alarm {
			border-color: ${colors.danger};
			background: ${colors.alpha(colors.danger, 0.15)};
			color: ${colors.danger};
			font-weight: bold;
		}

		&.installed {
			border-color: ${colors.alpha(colors.success, 0.6)};
			color: ${colors.success};
		}
	`,
);

/** What no mod has a reason to do, said where it cannot be missed: never folded away. */
export const Alarm = styled.Component(
	({ colors, fontSize, radius, space }) => `
		color: ${colors.danger};
		border: 1px solid ${colors.danger};
		background: ${colors.alpha(colors.danger, 0.1)};
		border-radius: ${radius.md};
		padding: ${space.sm} ${space.md};
		font-size: ${fontSize.sm};
		display: flex;
		flex-direction: column;
		gap: ${space.xs};
		overflow-wrap: anywhere;
	`,
);

export const Warning = styled.Component(
	({ colors, fontSize }) => `
		color: ${colors.warning};
		font-size: ${fontSize.sm};
		overflow-wrap: anywhere;
	`,
);

/**
 * A command, a path or a code shown on the page: Code, on the overlay. One line is inline code, its copy button kept at
 * the end of the text however the text wraps.
 */
export const Command = styled(
	Code,
	({ colors, fontSize, radius, space }) => `
		background: ${colors.overlay};
		border-radius: ${radius.sm};
		padding: ${space.xs} ${space.sm};
		font-size: ${fontSize.sm};
		min-width: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;

		&:not(pre) {
			display: inline-flex;
			align-items: center;
			gap: ${space.xs};
			max-width: 100%;
			vertical-align: middle;

			& > button {
				flex: none;
			}
		}
	`,
	{ language: 'shell' },
);

/** A repository's picture, or a cube where its host has none to give without a request. */
export const Avatar = styled.Component(
	({ colors, radius }) => `
		flex: none;
		border-radius: ${radius.md};
		background: ${colors.raised};
		object-fit: cover;
	`,
);

/** A picture `size` pixels square; without one, the first letter of `name`, when given, in its place. */
export const avatar = (url, size = 48, name) => {
	const picture = new Avatar({
		tag: url ? 'img' : 'div',
		...(url ? { attributes: { src: url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' } } : {}),
		...(!url && name
			? { textContent: name.trim().charAt(0).toUpperCase(), attributes: { 'aria-hidden': 'true' } }
			: {}),
		style: {
			width: `${size}px`,
			height: `${size}px`,
			...(!url && name
				? {
						display: 'grid',
						placeItems: 'center',
						fontSize: `${Math.round(size / 2)}px`,
						fontWeight: 'bold',
						color: theme.colors.muted,
					}
				: {}),
		},
	});

	// Mod icons are mostly pixel art, which smoothing blurs when it is drawn larger than it was made
	picture.elem.addEventListener('load', () => {
		if (picture.elem.naturalWidth < size) picture.elem.style.imageRendering = 'pixelated';
	});

	return picture;
};

export const loadJson = async (url, signal) => {
	const response = await fetch(url, { signal });

	if (!response.ok) throw new Error(`${url} answered ${response.status}`);

	return response.json();
};

/** A repository's readme and where its relative links lead, or undefined when none of its candidates loads. */
export const fetchReadme = async (entry, readme, signal) => {
	const sources = readmeSources(entry, readme);

	for (const candidate of sources.candidates) {
		const response = await fetch(candidate, { signal }).catch(error => {
			if (error.name === 'AbortError') throw error;
		});

		if (response?.ok) return { markdown: await response.text(), sources };
	}

	return undefined;
};

const Stat = styled.Component(
	({ colors, fontSize, radius, space }) => `
		display: flex;
		flex-direction: column;
		padding: ${space.sm} ${space.md};
		border: 1px solid ${colors.border};
		border-radius: ${radius.md};
		min-width: 7em;

		& > strong {
			font-size: ${fontSize.xl};
		}
	`,
);

export const stat = (value, label) =>
	new Stat({ append: [new Component({ tag: 'strong', textContent: value }), label] });

export const paragraph = textContent => new Component({ tag: 'p', textContent, style: { margin: 0 } });

/** A repository's own description, or its summary marked with where it came from. */
export const about = found =>
	found === undefined
		? []
		: [
				new Component({
					tag: 'p',
					style: { margin: 0 },
					append: [found.text, ...(found.from ? [new Meta({ tag: 'span', textContent: ` (${found.from})` })] : [])],
				}),
			];

/**
 * Wide enough for the bar to hold the page's name on its one line, beside the breadcrumb, with the index's places in
 * the middle; narrower, the name takes a line of its own when it doesn't fit, as on a phone.
 */
const BAR_WIDE = '(min-width: 900px)';

const Places = styled.Component(
	({ colors, space }) => `
		display: flex;
		align-items: center;
		gap: ${space.xs};
		margin-left: ${space.md};

		@media ${BAR_WIDE} {
			position: absolute;
			left: 50%;
			transform: translateX(-50%);
			margin-left: 0;
		}

		& > a[aria-current] {
			color: ${colors.white};
			text-decoration: underline;
			text-underline-offset: 4px;
		}
	`,
);

/** Where the index says how to get ender, the launcher that installs what it lists. */
export const LAUNCHER = hrefOf(ROUTES.get);

/** ender's teals, as the launcher's readme draws its Get ender button. */
const TEAL = { deep: '#0b4d47', face: '#127265', top: '#1ba08f' };

const ENDER_MARK = icon.replace('<svg ', '<svg aria-hidden="true" ');

/** The Get ender button the launcher's readme opens on, at a bar's height. */
const GetEnderLink = styled(
	Link,
	({ colors, fontSize, space }) => `
		display: inline-flex;
		align-items: center;
		gap: ${space.xs};
		padding: 3px ${space.sm} 3px 6px;
		border: 2px solid ${TEAL.top};
		border-radius: 10px;
		background: ${TEAL.deep};
		color: ${colors.white};
		font-size: ${fontSize.md};
		font-weight: 700;
		line-height: 1.2;
		white-space: nowrap;
		text-decoration: none;

		& > svg {
			width: 24px;
			height: 24px;
			flex-shrink: 0;
		}

		&:hover,
		&:focus-visible {
			background: ${TEAL.face};
			color: ${colors.white};
		}
	`,
);

export const getEnderButton = () =>
	new GetEnderLink({
		href: LAUNCHER,
		tooltip: false,
		innerHTML: `${ENDER_MARK}<span>Get ender</span>`,
	});

/** Where the index tells mod authors what it reads from their repositories, or one part of that. */
export const authorsPath = part => hrefOf(part ? routeTo('authorsPart', { part }) : ROUTES.authors);

/** Where the index says what each finding of its scan means, or one of them. */
export const findingsPath = part => hrefOf(part ? routeTo('findingsPart', { part }) : ROUTES.findings);

/**
 * Shown only on a page ender is not serving: there it is the launcher's own, and the way to get ender is no news.
 * Hidden until that is known, so it does not show and vanish.
 */
export const forStrangers = component => {
	component.elem.style.display = 'none';
	local.ready().then(served => {
		if (!served) component.elem.style.display = '';
	});

	return component;
};

/** The link asking the ender on this machine to show a mod's or a pack's page, as `ender open` reads it. */
export const enderLink = (kind, { host = 'github', repo }) => `ender://${kind}/${host}/${repo}`;

/** What Open in ender does, and what it does not: the browser says nothing when no ender is there to answer. */
export const OPEN_IN_ENDER =
	'Opens this page in ender, if it is installed, where nothing is installed until you press its button. If nothing happens, ender is not installed yet.';

/** Whether this system's ender can be handed an ender:// link: a Mac's Ender.app cannot read one yet. */
export const opensEnderLinks = (userAgent = navigator.userAgent) => systemOf(userAgent) !== 'mac';

/**
 * Open in ender, which opens the page in the ender on this machine, for a visitor whose system can hand it the link;
 * none where ender is the server, or on a Mac.
 */
export const openInEnderButtons = (kind, entry, userAgent = navigator.userAgent) =>
	opensEnderLinks(userAgent)
		? [
				forStrangers(
					new Link({
						variant: 'button',
						icon: 'arrow-up-right-from-square',
						href: enderLink(kind, entry),
						tooltip: OPEN_IN_ENDER,
						textContent: 'Open in ender',
					}),
				),
			]
		: [];

/** What the words under an install command add when Open in ender is beside it, naming the button that installs. */
export const openInEnderNote = (press, userAgent = navigator.userAgent) =>
	opensEnderLinks(userAgent)
		? ` Open in ender shows it in ender, where nothing is installed until you press ${press}; if nothing happens, ender is not installed yet.`
		: '';

/** Shown only when ender serves the page: what only this machine's ender can do. */
/** A dot on the link to Settings once a newer ender is out, so the update is found without going looking. */
const markWhenUpdateReady = link => {
	local.ready().then(async served => {
		if (!served) return;

		await local.loadUpgrade();

		if (!updateReady(local.upgrade)) return;

		link.elem.textContent = `${link.elem.textContent} \u2022`;
		link.elem.title = `ender ${local.upgrade.latest} is out`;
	});
};

export const forLocal = component => {
	component.elem.style.display = 'none';
	local.ready().then(served => {
		if (served) component.elem.style.display = '';
	});

	return component;
};

const PLACES = {
	mods: { label: 'Mods', href: hrefOf(ROUTES.mods) },
	packs: { label: 'Packs', href: hrefOf(ROUTES.packs) },
	instances: { label: 'Instances', href: hrefOf(ROUTES.instances), local: true },
	settings: { label: 'Settings', href: hrefOf(ROUTES.settings), local: true, marked: true },
};

/** The bar's breadcrumb: the views above this one, each a link, before the bar's heading; only the site shows on a phone. */
const Trail = styled.Component(
	({ colors, fontSize, media, space }) => `
		flex: 0 1 auto;
		display: flex;
		align-items: center;
		gap: ${space.xs};
		min-width: 0;
		white-space: nowrap;
		color: ${colors.muted};

		&:empty {
			display: none;
		}

		& > .site {
			flex-shrink: 0;
			font-size: ${fontSize.lg};
			font-weight: 600;
			color: ${colors.white};
			text-decoration: none;
		}

		@media ${BAR_WIDE} {
			max-width: 25%;
		}

		@media ${media.phone} {
			& .between,
			& > span:last-child {
				display: none;
			}
		}
	`,
);

/**
 * The bar's heading, the view's own name, leaves the middle of a wide bar to the index's places: the far side holds
 * the half beside them, and the heading takes what the breadcrumb leaves before them, from nothing, so a long name is
 * cut short rather than wrapping the bar. A phone keeps the breadcrumb and the far side on the first line, leaving out
 * the heading of a page that names itself below, and gives the places the second.
 */
const SiteToolbar = styled(
	Toolbar,
	({ media, space }) => `
		& > .heading {
			flex: 0 1 auto;
			margin-left: ${space.xs};
		}

		@media ${media.phone} {
			flex-wrap: wrap;

			& > .start {
				flex: 1 1 0;
			}

			&:has(> .start:not(:empty)) > .heading {
				display: none;
			}

			& > .end {
				order: 1;
			}

			& > .places {
				order: 2;
				flex: 1 0 100%;
				margin-left: 0;
				overflow-x: auto;
			}
		}

		@media ${BAR_WIDE} {
			& > .heading {
				flex: 1 1 0;
			}

			& > .end {
				flex: 0 0 calc(50% + 170px);
				justify-content: flex-end;
			}
		}
	`,
);

/** The views above a page, each a link and a slash, the site first; the page itself is the bar's heading. */
export const trailSteps = (...above) =>
	above.flatMap((step, at) => {
		const between = at === 0 ? {} : { addClass: 'between' };

		return [
			new Link({ href: step.href, textContent: step.label, tooltip: false, ...between, ...step.options }),
			new Component({ tag: 'span', textContent: '/', attributes: { 'aria-hidden': 'true' }, ...between }),
		];
	});

/**
 * Every page's bar: the views above the page as links, the page's own name as the bar's heading, the index's own
 * places with the current one marked and the mods keeping the search they were left with, and on the far side the
 * link that leaves it, to its repository, where GitHub shows how to sponsor it. The search, the index's home, is
 * headed with the index's name. Given steps, the bar answers trail(...steps) to retell them once the page knows what
 * it shows.
 */
export const siteBar = (at, ...steps) => {
	const trail = new Trail({ tag: 'nav', addClass: 'start', attributes: { 'aria-label': 'Breadcrumb' } });
	const bar = new SiteToolbar({
		variant: 'bar',
		style: { position: 'relative' },
		append: [
			trail,
			new Places({
				tag: 'nav',
				addClass: 'places',
				append: Object.entries(PLACES).map(([place, { label, href, local: localOnly, marked }]) => {
					const link = new Link({
						variant: 'flat',
						href: place === 'mods' ? `${href}${location.search}` : href,
						textContent: label,
						tooltip: false,
						...(place === at ? { attributes: { 'aria-current': steps.length > 0 ? 'location' : 'page' } } : {}),
					});

					if (marked) markWhenUpdateReady(link);

					return localOnly ? forLocal(link) : link;
				}),
			}),
			new Row({
				addClass: 'end',
				style: { marginLeft: 'auto', flexWrap: 'nowrap' },
				append: [
					forStrangers(getEnderButton()),
					new Link({ variant: 'flat', href: REPOSITORY, target: '_blank', textContent: 'GitHub', tooltip: false }),
				],
			}),
		],
	});
	const site = {
		label: 'ender index',
		href: `${hrefOf(ROUTES.mods)}${location.search}`,
		options: { addClass: 'site' },
	};

	bar.trail = (...retold) => {
		const title = retold.at(-1)?.label ?? (at === 'mods' ? undefined : PLACES[at]?.label);

		trail.content(title === undefined ? [] : trailSteps(site, ...retold.slice(0, -1)));
		bar.options.heading = title ?? site.label;
	};
	bar.trail(...steps);

	return bar;
};

const Screenshots = styled.Component(
	({ colors, media, radius, space }) => `
		display: flex;
		gap: ${space.sm};
		overflow-x: auto;
		scroll-snap-type: x proximity;
		padding-bottom: ${space.xs};

		& img {
			display: block;
			height: 180px;
			max-width: 320px;
			object-fit: cover;
			border-radius: ${radius.md};
			background: ${colors.raised};
			scroll-snap-align: start;
		}

		@media ${media.phone} {
			& img {
				height: 140px;
				max-width: 240px;
			}
		}
	`,
);

/** A row of the pictures a readme shows of its mod, each opening at full size; one that does not load is let go. */
export const screenshots = (title, shots) => {
	const strip = new Screenshots({
		append: shots.map(url => {
			const link = new Link({
				href: url,
				target: '_blank',
				attributes: { rel: 'noopener noreferrer' },
				tooltip: 'Open the full picture',
				append: new Component({
					tag: 'img',
					attributes: {
						src: url,
						alt: `A picture from the readme of ${title}`,
						loading: 'lazy',
						referrerpolicy: 'no-referrer',
					},
				}),
			});

			link.elem.querySelector('img').addEventListener('error', () => {
				link.elem.remove();
				if (strip.elem.childElementCount === 0) strip.elem.remove();
			});

			return link;
		}),
	});

	return shots.length > 0 ? [strip] : [];
};

/** Room for a tile per mod, as many to a row as the column fits. */
export const Tiles = styled.Component(
	({ space }) => `
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: ${space.sm};
	`,
);

export const Clamped = styled.Component(
	({ colors, fontSize }) => `
		color: ${colors.muted};
		font-size: ${fontSize.sm};
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	`,
);

export { TILES };

/** A mod in a few lines, leading to its page. */
const modTile = (other, note) =>
	new Card(
		{ tag: 'a', attributes: { href: hrefOf(modPath(other)) }, interactive: true },
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start' },
			append: [
				avatar(pictureUrl(other, 80), 40),
				new Stack({
					style: { minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.xs },
					append: [
						new Title({ textContent: titleOf(other) }),
						...(aboutOf(other) ? [new Clamped({ textContent: aboutOf(other).text })] : []),
						new Meta({ textContent: `${other.repo} · ${count(other.stars ?? 0)} stars` }),
						...(note ? [new Meta({ textContent: note })] : []),
					],
				}),
			],
		}),
	);

/** Up to a row or two of mods, each a tile leading to its page, with what `noteOf` says of it, if anything, beneath. */
export const tiles = (mods, most = TILES, noteOf = () => undefined) =>
	new Tiles({ append: mods.slice(0, most).map(mod => modTile(mod, noteOf(mod))) });

const Lightbox = styled.Component(
	({ radius, space }) => `
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: ${space.sm};

		& > img {
			display: block;
			max-width: 100%;
			max-height: calc(90vh - 180px);
			object-fit: contain;
			border-radius: ${radius.md};
		}
	`,
);

/** Whether a click on a link was a plain one, rather than one asking for a new tab or window. */
export const plainClick = event => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;

/**
 * Pictures shown one at a time in a large dialog, from the one pressed: Previous and Next, or the arrow keys, step
 * through them, each with its caption, and a link opens the file itself.
 */
export const lightbox = (title, pictures, start = 0) => {
	let at = start;
	const image = new Component({ tag: 'img', attributes: { referrerpolicy: 'no-referrer' } });
	const caption = new Component({ style: { alignSelf: 'stretch' } });
	const where = new Meta();
	const original = new Link({
		target: '_blank',
		attributes: { rel: 'noopener noreferrer' },
		textContent: 'Open the file',
	});
	const show = () => {
		const picture = pictures[at];

		image.elem.src = picture.url;
		image.elem.alt = picture.alt ?? `A picture of ${title}`;
		caption.content(picture.caption ?? []);
		where.elem.textContent = pictures.length > 1 ? `${at + 1} of ${pictures.length}` : '';
		original.elem.href = picture.url;
	};
	const step = by => {
		at = (at + by + pictures.length) % pictures.length;
		show();
	};
	const keys = event => {
		if (event.key === 'ArrowRight') step(1);
		if (event.key === 'ArrowLeft') step(-1);
	};
	const dialog = new Dialog({
		header: title,
		size: 'large',
		onClose: () => document.removeEventListener('keydown', keys),
		body: new Lightbox({ append: [image, caption, new Row({ append: [where, original] })] }),
		buttons: pictures.length > 1 ? ['Previous', 'Next', 'Close'] : ['Close'],
		onButtonPress: ({ button, closeDialog }) => (button === 'Close' ? closeDialog() : step(button === 'Next' ? 1 : -1)),
	});

	document.addEventListener('keydown', keys);
	show();

	return dialog;
};

/**
 * What closes every page: whose work the index shows. Its own code and records are MIT; a mod's name, icon, readme and
 * documents stay its author's, a shot its player's, and every jar is fetched from its author's own release.
 */
export const siteFooter = () =>
	new Component({
		tag: 'footer',
		style: { paddingBlock: theme.space.lg },
		append: new Meta({
			tag: 'p',
			style: { margin: 0, textAlign: 'center' },
			append: [
				"The index's code and records are under the ",
				new Link({ href: `${REPOSITORY}/blob/main/LICENSE`, target: '_blank', textContent: 'MIT license' }),
				". A mod's name, description, icon, readme and documents belong to its author, and a shot to the player who shared it. Jars come from their authors' own releases and are never copied here. ",
				new Link({ href: REPOSITORY, target: '_blank', textContent: 'Its source is on GitHub' }),
				', and there is ',
				new Link({ href: 'https://fatlard1993.github.io/', target: '_blank', textContent: 'more from fatlard1993' }),
				'.',
			],
		}),
	});

/** Segmented tabs that scroll sideways where they do not fit, rather than wrapping into a second row. */
export const ScrollTabs = styled(
	Tabs,
	() => `
		max-width: 100%;
		overflow-x: auto;
		flex-wrap: nowrap;
		white-space: nowrap;
	`,
);

const SupportButton = styled(
	Link,
	({ colors, fontSize, radius, space }) => `
		display: inline-block;
		max-width: 100%;
		padding: 2px ${space.sm};
		border: 1px solid ${colors.alpha(colors.danger, 0.5)};
		border-radius: ${radius.pill};
		font-size: ${fontSize.sm};
		text-decoration: none;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: middle;

		&:before {
			margin-right: 0.35em;
			color: ${colors.danger};
		}

		&:hover {
			background: ${colors.alpha(colors.danger, 0.12)};
		}
	`,
);

/**
 * A way to support someone, as every page draws one: a red heart and the site's name in a pill, cut short with an
 * ellipsis where it does not fit. `text` names it otherwise, and `tooltip` says more.
 */
export const supportButton = ({ url, label, text = label, tooltip = `Support them on ${label}` }) =>
	new SupportButton({
		href: url,
		target: '_blank',
		attributes: { rel: 'noopener noreferrer' },
		icon: 'heart',
		textContent: text,
		tooltip,
	});
