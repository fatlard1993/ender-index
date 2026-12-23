import { Button, Component, EmptyState, Link, styled } from '@vanilla-bean/components';
import { HOSTS } from 'ender-launcher/rank';

import { HEADING_PREFIX, Prose, headingAt, readmeNames, renderReadme } from './readmeProse';
import { docContents, docFolders, docRoute, listDocs, listedDocs, listingWait, wordsOf } from './repoDocs';
import { hrefOf } from './route';
import { readmeSources, repositoryUrl } from './search';
import { Meta, Stack, Warning, count, fetchReadme } from './ui';

/** Wide enough for the list of documents to stay beside the one being read. */
const BESIDE = '(min-width: 900px)';

const Layout = styled.Component(
	({ space }) => `
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: ${space.md};
		padding-top: ${space.md};

		@media ${BESIDE} {
			grid-template-columns: 240px minmax(0, 1fr);
			gap: ${space.xl};
			align-items: start;
		}
	`,
);

/** The documents, the open one's sections under it: beside it on a wide screen, and folded above it on a narrow one. */
const Contents = styled.Component(
	({ colors, fontSize, radius, space }) => `
		min-width: 0;

		& > button {
			width: 100%;
			margin: 0;
			border: 1px solid ${colors.border};
			text-align: left;
		}

		& > .list {
			display: none;
			flex-direction: column;
			gap: 2px;
			padding-block: ${space.sm};
		}

		&.unfolded > .list {
			display: flex;
		}

		& .folder {
			margin: ${space.md} 0 ${space.xs};
			padding-inline: ${space.sm};
			color: ${colors.muted};
			font-size: ${fontSize.xs};
			text-transform: uppercase;
			letter-spacing: 0.08em;
		}

		& a {
			display: block;
			padding: ${space.xs} ${space.sm};
			border-radius: ${radius.sm};
			color: ${colors.muted};
			text-decoration: none;
			overflow-wrap: anywhere;
		}

		& a:hover {
			color: ${colors.white};
		}

		& a[aria-current] {
			color: ${colors.white};
			background: ${colors.raised};
		}

		& a.section {
			padding-left: ${space.lg};
			font-size: ${fontSize.sm};
		}

		@media ${BESIDE} {
			position: sticky;
			top: 0;
			max-height: calc(100vh - 64px);
			overflow-y: auto;

			& > button {
				display: none;
			}

			& > .list {
				display: flex;
				padding-top: 0;
			}
		}
	`,
);

/**
 * A mod's documents besides its readme, each at an address of its own: a list of them by title, in the order the readme
 * names them, that stays beside the one being read with its sections under it. What the crawl kept lists them; without
 * it, as for a mod it has not looked at since, their host does, and a listing it cut short or would not give says so. A
 * document an address names is fetched whether or not a listing has it.
 * @param {object} entry - The mod
 * @param {object} record - Its record, for its readme's path and its documents
 * @param {object} options - What the panel tells the page, and asks of it
 * @param {Function} options.begin - Opens the first document, as the tab does, for a listing to be tried again
 * @param {Function} options.counted - Hears how many documents there are once known
 * @param {Function} options.titled - Hears the open document's title, and again when it is better known
 * @param {Function} options.lead - Leads a rendered document's links to the index's own pages
 * @param {Promise<string|undefined>} options.markdown - The readme's text, for the order and the names it gives them
 * @param {AbortSignal} options.signal - The page's
 * @returns {{panel: Component, count: (number|undefined), open: Function, first: Function, scrollTo: Function}} The
 *   panel, how many documents there are when that is known already, what opens one by its path, what answers the first
 *   one's path, listing them if need be, and what scrolls to a heading by its address
 */
export const docsPanel = (entry, record, { begin, counted, titled, lead, markdown, signal }) => {
	const host = HOSTS[entry.host ?? 'github'] ?? 'GitHub';
	const top = readmeSources(entry, null);
	const names = readmeNames(entry);
	const headings = new Map();
	const known = record.docs ? { docs: record.docs, more: record.docsMore } : undefined;
	const list = new Component({ addClass: 'list' });
	const unfold = new Button({
		variant: 'flat',
		icon: 'bars',
		textContent: 'Documents',
		attributes: { 'aria-expanded': 'false' },
		onPointerPress: () => fold(!contents.elem.classList.contains('unfolded')),
	});
	const contents = new Contents({
		tag: 'nav',
		attributes: { 'aria-label': 'Documents' },
		append: [unfold, list],
	});
	const article = new Stack({ style: { minWidth: '0' } });
	const layout = new Layout({ append: [contents, article] });
	let readme;
	let listed;
	let listing;
	let current;
	let sections = [];

	const fold = open => {
		contents.elem.classList.toggle('unfolded', open);
		unfold.elem.setAttribute('aria-expanded', String(open));
	};
	const inRepository = () =>
		new Meta({
			tag: 'p',
			append: [
				'Every document is in the repository: ',
				new Link({ href: repositoryUrl(entry), target: '_blank', textContent: `${entry.repo} on ${host}` }),
			],
		});
	const inOrder = () =>
		docContents(entry, listed?.docs ?? [], { markdown: readme, readme: record.readme, headings, names });
	const titleIn = (docs, path) => docs.find(doc => doc.path === path)?.title ?? headings.get(path) ?? wordsOf(path);

	const row = (path, title) => [
		new Link({
			href: hrefOf(docRoute(entry, path)),
			textContent: title,
			tooltip: false,
			...(path === current ? { attributes: { 'aria-current': 'page' } } : {}),
		}),
		...(path === current
			? sections.map(
					({ anchor, text }) =>
						new Link({
							addClass: 'section',
							href: `${hrefOf(docRoute(entry, path))}#${encodeURIComponent(anchor)}`,
							textContent: text,
							tooltip: false,
						}),
				)
			: []),
	];

	const draw = () => {
		const docs = inOrder();
		const named = docs.filter(doc => doc.named);
		const rest = docFolders(docs.filter(doc => !doc.named).map(({ path }) => path));
		const titles = new Map(docs.map(({ path, title }) => [path, title]));
		const alone = named.length === 0 && rest.length === 1;

		contents.elem.style.display = docs.length === 0 ? 'none' : '';
		list.content([
			...named.flatMap(({ path, title }) => row(path, title)),
			...rest.flatMap(({ folder, paths }) => [
				...(alone
					? []
					: [
							new Component({
								addClass: 'folder',
								textContent: folder === '' ? 'In the repository' : folder.replace(/\/$/, ''),
							}),
						]),
				...paths.flatMap(path => row(path, titles.get(path))),
			]),
			...(listed?.more > 0
				? [
						new Meta({
							tag: 'p',
							append: new Link({
								href: repositoryUrl(entry),
								target: '_blank',
								textContent: `and ${count(listed.more)} more in the repository`,
							}),
						}),
					]
				: []),
			...(listed?.truncated
				? [
						new Warning({
							tag: 'p',
							textContent: `The repository has more files than ${host} lists in one answer, so documents past them are missing here.`,
						}),
						inRepository(),
					]
				: []),
		]);

		if (current === undefined) return;

		const title = titleIn(docs, current);

		unfold.options.textContent = title;
		titled(title);
	};

	/** The documents, from the crawl's record or else from their host, asked once unless it failed. */
	const load = () => {
		listing ??= (
			known
				? Promise.resolve(known)
				: listDocs(entry, record.readme, signal).then(({ docs, truncated }) => ({
						docs: docs.map(path => ({ path })),
						truncated,
					}))
		).then(found => {
			listed = found;
			counted(found.docs.length + (found.more ?? 0));
			draw();
		});
		listing.catch(() => (listing = undefined));

		return listing;
	};

	const failed = (title, message, retry, icon = 'triangle-exclamation') =>
		article.content([
			new EmptyState({ icon, title, message, action: { textContent: 'Try again', onPointerPress: retry } }),
			inRepository(),
		]);

	const scrollTo = hash => headingAt(article.elem, hash)?.scrollIntoView();

	const show = (path, found, hash) => {
		const prose = new Prose({ tag: 'article' });

		prose.elem.innerHTML = renderReadme(found.markdown, found.sources, window);

		const first = prose.elem.querySelector('h1');

		if (first?.textContent.trim()) headings.set(path, first.textContent.trim());

		sections = [...prose.elem.querySelectorAll('h2[id]')].map(heading => ({
			anchor: heading.id.slice(HEADING_PREFIX.length),
			text: heading.textContent,
		}));
		lead(prose, docRoute(entry, path));
		article.content([
			prose,
			new Meta({
				tag: 'p',
				append: new Link({
					href: top.page(path, { root: true }),
					target: '_blank',
					textContent: `${path} on ${host}`,
				}),
			}),
		]);
		draw();
		scrollTo(hash);
	};

	const open = (path, hash) => {
		current = path;
		sections = [];
		fold(false);
		draw();
		// The document is what was asked for: a listing its host refuses leaves it readable, with no list beside it
		load().catch(() => {});
		article.content(new EmptyState({ loading: true, title: `Fetching ${titleIn(inOrder(), path)}` }));

		return fetchReadme(entry, path, signal)
			.then(found => {
				if (signal.aborted || current !== path) return;

				if (found) show(path, found, hash);
				else
					failed(
						`${path} did not load`,
						`${host} did not give the file at ${path}. It may have been moved or renamed since it was linked.`,
						() => open(path, hash),
						'file-lines',
					);
			})
			.catch(error => {
				if (error.name !== 'AbortError' && current === path)
					failed(`${path} did not load`, error.message, () => open(path, hash));
			});
	};

	/** The path of the first document, once they are listed; undefined, with the panel saying why, when there is none. */
	const first = async () => {
		current = undefined;
		draw();
		if (!known) article.content(new EmptyState({ loading: true, title: listingWait(entry.host ?? 'github') }));

		try {
			readme ??= await markdown;
			await load();
		} catch (error) {
			if (error.name === 'AbortError' || signal.aborted) return undefined;

			failed(
				error.limited ? `${host} asks to wait before listing the documents` : 'The documents did not list',
				error.message,
				begin,
			);

			return undefined;
		}

		const [found] = inOrder();

		if (found) return found.path;

		article.content([
			new EmptyState({
				icon: 'file-lines',
				title: listed.truncated ? 'No documents among the files listed' : 'No documents besides the readme',
				message: listed.truncated
					? `None of the files ${host} listed is a markdown document besides the readme.`
					: 'The repository has no document for its players besides its readme.',
			}),
			inRepository(),
		]);

		return undefined;
	};

	markdown.then(found => {
		readme = found;
		if (listed && !signal.aborted) draw();
	});

	return {
		panel: layout,
		count: known ? known.docs.length + (known.more ?? 0) : listedDocs(entry, record.readme)?.docs.length,
		open,
		first,
		scrollTo,
	};
};
