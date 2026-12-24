import {
	Button,
	Card,
	Component,
	Content,
	EmptyState,
	Input,
	Link,
	Notify,
	SectionLabel,
	Tabs,
	View,
	styled,
	theme,
} from '@vanilla-bean/components';

import { HOSTS } from 'ender-launcher/rank';
import { loadListing, loadPackPage, loadPacks } from './data';
import { modrinthProjects } from './modrinthProjects';
import { local } from './local';
import { Prose, renderReadme } from './readmeProse';
import { Front, LITTLE, leadPicture, liftPicture, mayLead, written } from './front';
import { BRAND } from './brands';
import { installRow, packCard, packChips, packFace, packWarnings, sourceNote } from './packs';
import { FILTERS, comparePacks, filtersFor, listed, packRows, rowName } from './packMods';
import { readMoreOf } from './instanceMods';
import {
	aboutOf,
	collectionKey,
	kindOf,
	packPath,
	pictureUrl,
	similarPacks,
	readmeSources,
	screenshotsOf,
	repositoryUrl,
	LOADERS,
	titleOf,
	writePackQuery,
} from './search';
import {
	Chip,
	Clamped,
	getEnderButton,
	ScrollTabs,
	Meta,
	Row,
	Stack,
	Tiles,
	Title,
	about,
	avatar,
	count,
	date,
	fetchReadme,
	forLocal,
	forStrangers,
	openInEnderButtons,
	openInEnderNote,
	siteBar,
	stat,
	siteFooter,
} from './ui';
import { text } from './markup';
import { ROUTES, hrefOf, navigate } from './route';
import { packNaming, pageTitle } from './pageTitle';

/** Where a pack's mods come from, each kind a share of one bar, told again beneath it in words. */
const KINDS = [
	{ id: 'indexed', label: 'in the index', color: () => BRAND.ender },
	{ id: 'link', label: 'from their own link', color: colors => colors.accent },
	{ id: 'modrinth', label: 'from Modrinth', color: () => BRAND.modrinth, note: sourceNote('Modrinth') },
	{ id: 'curseforge', label: 'from CurseForge', color: () => BRAND.curseforge, note: sourceNote('CurseForge') },
	{ id: 'none', label: 'no jar found', color: colors => colors.danger },
];

const Bar = styled.Component(
	({ colors, radius }) => `
		display: flex;
		height: 10px;
		overflow: hidden;
		border-radius: ${radius.md};
		background: ${colors.raised};

		& > span {
			display: block;
			height: 100%;
		}

		${KINDS.map(kind => `& > .${kind.id} { background: ${kind.color(colors)}; }`).join('\n')}
	`,
);

const Swatch = styled.Component(
	({ colors, space }) => `
		display: inline-block;
		width: 0.7em;
		height: 0.7em;
		margin-right: ${space.xs};
		border-radius: 2px;

		${KINDS.map(kind => `&.${kind.id} { background: ${kind.color(colors)}; }`).join('\n')}
	`,
);

const coverage = mods => {
	const counted = KINDS.map(kind => ({ ...kind, count: mods.filter(mod => kindOf(mod) === kind.id).length })).filter(
		kind => kind.count > 0,
	);

	return new Stack({
		style: { gap: theme.space.xs },
		append: [
			new Bar({
				attributes: { role: 'img', 'aria-label': counted.map(kind => `${kind.count} ${kind.label}`).join(', ') },
				append: counted.map(
					kind =>
						new Component({
							tag: 'span',
							addClass: kind.id,
							title: `${count(kind.count)} ${kind.label}`,
							style: { width: `${(kind.count / mods.length) * 100}%` },
						}),
				),
			}),
			new Row({
				style: { gap: theme.space.md },
				append: counted.map(
					kind =>
						new Meta({
							...(kind.note ? { attributes: { title: kind.note } } : {}),
							append: [new Swatch({ tag: 'span', addClass: kind.id }), `${count(kind.count)} ${kind.label}`],
						}),
				),
			}),
		],
	});
};

const JARS = {
	indexed: "from its author's releases",
	modrinth: 'jar from Modrinth',
	curseforge: 'jar from CurseForge',
	link: 'jar from its own link',
	none: 'no download found',
};

/** JARS, for a resource or shader pack, which is a zip rather than a jar. */
const FILES = {
	modrinth: 'from Modrinth',
	curseforge: 'from CurseForge',
	link: 'from its own link',
	none: 'no download found',
};

const KIND_WORDS = { resourcepacks: 'resource pack', shaderpacks: 'shader pack' };

const away = { target: '_blank', attributes: { rel: 'noopener noreferrer' } };

/** The project a pack names something by, as readMoreOf takes it. */
const publishedAs = mod => {
	if (mod.modrinth) return { source: 'modrinth', id: mod.modrinth };
	if (mod.curseforge) return { source: 'curseforge', id: mod.curseforge };

	return {};
};

/**
 * Something a pack installs, in a few lines as an instance's card shows it: its picture, name and what it is about,
 * from the index where the index has it, else from Modrinth (modrinthProjects.js), else from what CurseForge told the
 * crawl, with the pack's own words for an optional one; whether it is a resource or shader pack and whether it is optional; where its jar comes from; and where
 * to read more and its source.
 */
export const entryCard = (mod, { project: asked, indexed } = {}) => {
	const project = asked ?? (mod.icon || mod.summary ? { icon: mod.icon, description: mod.summary } : undefined);
	const kind = indexed ? 'indexed' : mod.jar;
	const readMore = readMoreOf(publishedAs(mod), indexed, mod.kind);
	const name = indexed ? titleOf(indexed) : (project?.title ?? mod.name);
	const about = (indexed ? aboutOf(indexed)?.text : project?.description) ?? mod.description;
	const facts = [
		KIND_WORDS[mod.kind],
		mod.optional && (mod.default ? 'optional, on by default' : 'optional, off by default'),
		(mod.kind ? FILES : JARS)[kind],
	]
		.filter(Boolean)
		.join(' · ');

	return new Card(
		{},
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				avatar(indexed ? pictureUrl(indexed, 80) : project?.icon, 40, name),
				new Stack({
					style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.xs },
					append: [
						new Title({ tag: 'h3', textContent: name, style: { margin: 0 } }),
						...(about ? [new Clamped({ textContent: about })] : []),
						new Meta({ append: [...(kind ? [new Swatch({ tag: 'span', addClass: kind })] : []), facts] }),
						new Row({
							style: { columnGap: theme.space.md, rowGap: theme.space.xs, fontSize: theme.fontSize.sm },
							append: [
								...(readMore
									? [new Link({ href: readMore.href, textContent: readMore.label, ...(readMore.away ? away : {}) })]
									: []),
								...(mod.source ? [new Link({ href: mod.source, textContent: 'Its source', ...away })] : []),
							],
						}),
					],
				}),
			],
		}),
	);
};

/** The Modrinth projects a pack names among what it installs and the index has not got. */
const modrinthNamed = entries => entries.filter(entry => !entry.key && entry.modrinth).map(entry => entry.modrinth);

/** The servers a pack adds to the game's multiplayer list, as a few lines under its mods; nothing when it adds none. */
export const packServers = pack =>
	(pack.servers ?? []).length > 0
		? [
				new Stack({
					style: { gap: theme.space.sm, marginTop: theme.space.lg },
					append: [
						new SectionLabel({ level: 2, textContent: `Servers (${count(pack.servers.length)})` }),
						new Meta({
							tag: 'p',
							textContent:
								"Added to the game's multiplayer list after a player's own, and taken off when the pack drops them.",
						}),
						...pack.servers.map(
							server =>
								new Row({
									append: [new Chip({ textContent: server.name }), new Meta({ textContent: server.address })],
								}),
						),
					],
				}),
			]
		: [];

/** A readme's opening paragraph, as a pack's summary where it gives none: the first of some length that is mostly words, not links or badges. */
export const openingOf = prose =>
	[...prose.querySelectorAll('p')]
		.map(paragraph => ({
			text: paragraph.textContent.replaceAll(/\s+/g, ' ').trim(),
			linked: [...paragraph.querySelectorAll('a')].reduce((sum, link) => sum + link.textContent.length, 0),
		}))
		.find(({ text, linked }) => text.length >= 40 && linked < text.length / 2)?.text;

/** What a pack pins and asks for, beside its version: who made it, its loader's exact version, and its memory. */
export const packByline = pack => [
	...(pack.version ? [new Meta({ textContent: `version ${pack.version}` })] : []),
	...(pack.author ? [new Meta({ textContent: `by ${pack.author}` })] : []),
	...(pack.loaderVersion
		? [new Meta({ textContent: `${LOADERS[pack.loader] ?? pack.loader} ${pack.loaderVersion}` })]
		: []),
	...(pack.memory ? [new Meta({ textContent: `asks for ${Math.round(pack.memory / 1024)} GB of memory` })] : []),
];

const FilterTabs = styled(
	ScrollTabs,
	({ space }) => `
		${FILTERS.filter(filter => filter.color)
			.map(
				filter => `& > [data-tab='${filter.id}']::before {
			content: '';
			display: inline-block;
			width: 0.6em;
			height: 0.6em;
			margin-right: ${space.xs};
			border-radius: 2px;
			background: ${filter.color};
		}`,
			)
			.join('\n')}
	`,
);

/**
 * Everything the pack installs, as one A to Z list of tiles: filtered by where each comes from, by whether a player
 * chooses it, or to its resource and shader packs, and to those with every typed word in them.
 */
export const modsPanel = (pack, byKey) => {
	const rows = packRows(pack, byKey);
	const filter = new Input({
		type: 'search',
		placeholder: `Filter its ${count(pack.count)} mods`,
		attributes: { 'aria-label': 'Filter its mods' },
		style: { maxWidth: '320px' },
	});
	const said = new Meta({ tag: 'p' });
	const shown = new Stack();
	let chosen = 'all';
	// What Modrinth says of the mods the index has not got, once it answers
	let published = new Map();
	const projectOf = row => (row.mod.modrinth ? published.get(row.mod.modrinth) : undefined);
	const nameOf = row => rowName(row, projectOf(row));
	const textOf = row =>
		[
			nameOf(row),
			row.indexed?.repo,
			row.indexed ? aboutOf(row.indexed)?.text : projectOf(row)?.description,
			row.mod.file,
			row.mod.summary,
			row.mod.description,
		]
			.filter(Boolean)
			.join(' ');
	const draw = () => {
		const words = String(filter.options.value).split(/\s+/).filter(Boolean);
		const found = listed(rows, chosen, words, nameOf, textOf);

		said.elem.textContent = FILTERS.find(each => each.id === chosen)?.note ?? '';
		shown.content(
			found.length > 0
				? new Tiles({
						attributes: { 'aria-label': 'Its mods' },
						append: found.map(row => entryCard(row.mod, { indexed: row.indexed, project: projectOf(row) })),
					})
				: new EmptyState({
						icon: 'magnifying-glass',
						title: 'None of its mods match',
						message: `No mod of the pack has every word of "${words.join(' ')}" in its name or description`,
					}),
		);
	};
	const tabs = new FilterTabs({
		variant: 'segmented',
		tabs: filtersFor(rows).map(({ id, label, count: listing }) => ({ id, label, count: listing })),
		selected: 'all',
		onChange: ({ value }) => {
			chosen = value;
			draw();
		},
	});

	filter.elem.addEventListener('input', draw);
	draw();
	modrinthProjects(modrinthNamed([...pack.mods, ...(pack.extras ?? [])]))
		.then(found => {
			published = found;
			if (found.size > 0) draw();
		})
		.catch(() => {});

	return new Stack({
		style: { gap: theme.space.sm },
		append: [new Row({ style: { alignItems: 'center' }, append: [tabs, filter] }), said, shown, ...packServers(pack)],
	});
};

/** A pack's game version and loader, as Compare says them. */
const gameOf = pack =>
	[pack.minecraft && `Minecraft ${pack.minecraft}`, LOADERS[pack.loader] ?? pack.loader].filter(Boolean).join(', ');

/** Two packs set side by side: the game each plays, what each installs that the other does not, and what both do. */
export const comparison = (pack, other, byKey, published = new Map()) => {
	const { onlyHere, onlyThere, both, sameGame } = comparePacks(pack, other, byKey);
	const tiles = rows =>
		new Tiles({
			append: rows.map(row =>
				entryCard(row.mod, {
					indexed: row.indexed,
					project: row.mod.modrinth ? published.get(row.mod.modrinth) : undefined,
				}),
			),
		});
	const listing = (rows, label) =>
		rows.length === 0 ? [] : [new SectionLabel({ textContent: `${label} (${count(rows.length)})` }), tiles(rows)];
	const shared = new Stack();
	const showShared = new Button({
		variant: 'flat',
		textContent: 'Show them',
		onPointerPress: () => {
			shared.content(tiles(both));
			showShared.elem.remove();
		},
	});

	return [
		new Row({
			style: { alignItems: 'baseline' },
			append: [
				new Title({ tag: 'h2', textContent: `Beside ${other.name}`, style: { margin: 0 } }),
				new Link({ href: packPath(other), textContent: 'Its page' }),
			],
		}),
		new Meta({
			tag: 'p',
			textContent: sameGame
				? `Both play on ${gameOf(pack)}. A pack names no version of its mods here, so a mod both have may differ in its build.`
				: `${pack.name} plays on ${gameOf(pack)}, ${other.name} on ${gameOf(other)}, so a mod both have is a different build in each.`,
		}),
		...listing(onlyHere, `Only in ${pack.name}`),
		...listing(onlyThere, `Only in ${other.name}`),
		...(both.length > 0
			? [
					new Row({ append: [new SectionLabel({ textContent: `In both (${count(both.length)})` }), showShared] }),
					shared,
				]
			: [new Meta({ tag: 'p', textContent: 'They have nothing in common.' })]),
	];
};

/**
 * This pack beside another the index lists, chosen by its name or from the packs alike. Answers the panel, and how to
 * compare it with a pack from the listing.
 */
const comparePanel = (pack, byKey) => {
	const picker = new Input({
		type: 'search',
		placeholder: 'Find a pack',
		attributes: { 'aria-label': 'Find a pack to compare it with' },
		style: { maxWidth: '320px' },
	});
	const choices = new Row();
	const shown = new Stack({
		append: new Meta({ tag: 'p', textContent: 'Choose a pack to see what each has that the other does not.' }),
	});
	let packs = [];
	// The comparison asked for last, so one still loading never draws over a pack chosen after it
	let latest;
	const compareWith = async listed => {
		const asked = Symbol(listed.repo);

		latest = asked;
		shown.content(new EmptyState({ loading: true, title: `Loading ${listed.name}` }));

		try {
			const other = await loadPackPage(listed.host ?? 'github', listed.repo);

			if (asked !== latest) return;
			if (!other) {
				shown.content(
					new EmptyState({ icon: 'magnifying-glass', title: `${listed.repo} is not a pack the index lists` }),
				);

				return;
			}

			shown.content(comparison(pack, other, byKey));
			// Drawn again once Modrinth names and pictures what the index has not got, as the Mods tab is
			const named = modrinthNamed([pack, other].flatMap(each => [...each.mods, ...(each.extras ?? [])]));
			const published = await modrinthProjects(named).catch(() => new Map());

			if (published.size > 0 && asked === latest) shown.content(comparison(pack, other, byKey, published));
		} catch (error) {
			if (asked !== latest) return;

			shown.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: `${listed.name} did not load`,
					message: error.message,
					action: { textContent: 'Try again', onPointerPress: () => compareWith(listed) },
				}),
			);
		}
	};
	const offer = () => {
		const words = String(picker.options.value).toLowerCase().split(/\s+/).filter(Boolean);
		const found =
			words.length === 0
				? []
				: packs
						.filter(other => other.repo !== pack.repo || other.host !== pack.host)
						.filter(other => words.every(word => `${other.name} ${other.repo}`.toLowerCase().includes(word)))
						.slice(0, 8);

		choices.content(
			found.map(
				other =>
					new Button({
						variant: 'flat',
						textContent: other.name,
						title: other.repo,
						onPointerPress: () => compareWith(other),
					}),
			),
		);
	};

	picker.elem.addEventListener('input', offer);

	return {
		panel: new Stack({ style: { gap: theme.space.sm }, append: [picker, choices, shown] }),
		compareWith,
		offerFrom: listed => {
			packs = listed;
			offer();
		},
	};
};

const importButton = pack =>
	forLocal(
		new Button({
			icon: 'download',
			textContent: 'Import as an instance',
			onPointerPress: async () => {
				try {
					await local.importPack(pack.install.replace(/^ender import /, ''));
					new Notify({ intent: 'success', content: `Importing ${pack.name}; it is followed on Instances` });
					navigate(ROUTES.instances);
				} catch (error) {
					new Notify({ intent: 'danger', content: `ender could not import ${pack.name}: ${error.message}` });
				}
			},
		}),
	);

export default class PackPage extends View {
	build() {
		const { host, owner, name } = this.options;
		const repo = `${owner}/${name}`;
		const body = new Stack({ append: new EmptyState({ loading: true, title: `Loading ${repo}` }) });
		const bar = siteBar('packs', { label: repo });

		this.content([
			bar,
			new Content({
				column: 1180,
				style: { paddingBlock: theme.space.md, overflowWrap: 'anywhere' },
				append: [body, siteFooter()],
			}),
		]);

		// The mods' names and pictures come from the whole listing, which is long in loading: the rest does not wait for it
		const listing = loadListing()
			.catch(() => [])
			.then(found => new Map(found.map(entry => [collectionKey(entry), entry])));

		loadPackPage(host, repo)
			.then(pack => {
				if (this.signal.aborted) return;

				if (!pack) {
					body.content(
						new EmptyState({
							icon: 'magnifying-glass',
							title: `${repo} is not a pack the index lists`,
							action: new Link({ variant: 'button', href: hrefOf(ROUTES.packs), textContent: 'Every pack' }),
						}),
					);

					return;
				}

				document.title = pageTitle(packNaming(pack).title, packNaming(pack).kind);
				bar.trail({ label: pack.name });
				this.show(pack, listing);
			})
			.catch(error =>
				body.content(
					new EmptyState({
						icon: 'triangle-exclamation',
						title: `${repo} did not load`,
						message: error.message,
						action: { textContent: 'Try again', onPointerPress: () => this.render() },
					}),
				),
			);

		this.body = body;
	}

	show(pack, listing) {
		const { signal } = this;
		const owner = pack.repo.split('/')[0];
		const waiting = title => new Stack({ append: new EmptyState({ loading: true, title }) });
		const words = waiting('Fetching the readme');
		const mods = waiting('Reading its mods');
		const compared = waiting('Reading its mods');
		const similar = new Stack();
		const picture = new Stack({ addClass: 'picture' });
		const reading = new Component({ addClass: 'readme', append: words });
		let hasReadme = pack.host === 'github';
		let alike = [];
		const seeMods = new Button({
			variant: 'flat',
			icon: 'list',
			textContent: `See all ${count(pack.count)} mods`,
			style: { alignSelf: 'flex-start' },
			onPointerPress: () => {
				tabs.options.selected = 'mods';
				tabs.elem.scrollIntoView();
			},
		});
		const front = new Front({
			append: [
				new Component({ addClass: 'main', append: [picture, reading] }),
				new Component({
					addClass: 'aside',
					append: [
						new Stack({
							addClass: 'get',
							append: [
								installRow(
									pack,
									importButton(pack),
									...openInEnderButtons('pack', pack),
									forStrangers(getEnderButton()),
								),
								forStrangers(
									new Meta({
										tag: 'p',
										textContent: `The command makes an instance of it, every mod installed, with ender: the launcher this index is made for.${openInEnderNote('Import as an instance')}`,
									}),
								),
							],
						}),
						new Stack({
							addClass: 'answer',
							style: { gap: theme.space.sm },
							append: [
								...written(`<h2>${text(`What mods are in ${pack.name}?`)}</h2>`),
								new Meta({
									tag: 'p',
									style: { margin: 0 },
									textContent: `${count(pack.count)} ${pack.count === 1 ? 'mod' : 'mods'}, by where each jar comes from:`,
								}),
								coverage(pack.mods),
								seeMods,
							],
						}),
						new Stack({
							addClass: 'more',
							append: new Row({
								append: [
									...(pack.stars === undefined ? [] : [stat(count(pack.stars), 'stars')]),
									...(pack.downloads === undefined ? [] : [stat(count(pack.downloads), 'downloads on Modrinth')]),
									...(pack.pushed
										? [stat(date(pack.pushed), pack.host === 'modrinth' ? 'last updated' : 'last pushed')]
										: []),
								],
							}),
						}),
					],
				}),
			],
		});
		const panels = { overview: front, mods: new Stack({ append: mods }), similar, compare: compared };
		const tabsFor = () => [
			// With no readme to open on, a pack opens on what it installs
			...(hasReadme
				? [
						{ id: 'overview', label: 'Overview' },
						{ id: 'mods', label: 'Mods', count: pack.count },
					]
				: [{ id: 'overview', label: 'Mods', count: pack.count }]),
			...(alike.length > 0 ? [{ id: 'similar', label: 'Similar packs', count: alike.length }] : []),
			{ id: 'compare', label: 'Compare' },
		];
		const tabs = new Tabs({
			tabs: tabsFor(),
			panels,
			selected: 'overview',
			style: { marginTop: theme.space.md, overflowY: 'hidden' },
		});
		const openOnMods = () => {
			hasReadme = false;
			seeMods.elem.remove();
			reading.content(mods);
			if (tabs.options.selected === 'mods') tabs.options.selected = 'overview';
			tabs.options.tabs = tabsFor();
		};

		const summary = new Stack({ append: about(pack.description ? { text: pack.description } : undefined) });

		this.body.content([
			new Row({
				style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.lg },
				append: [
					packFace(pack, 96),
					new Stack({
						style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.sm },
						append: [
							new Title({
								tag: 'h1',
								textContent: pack.name,
								style: { margin: 0, fontSize: theme.fontSize.xl, lineHeight: '1.2' },
							}),
							new Row({
								append: [
									new Link({
										href: repositoryUrl(pack),
										target: '_blank',
										textContent:
											{ gist: `A gist by ${owner}`, modrinth: 'Its page on Modrinth' }[pack.host] ??
											`${pack.repo} on ${HOSTS[pack.host] ?? 'GitHub'}`,
									}),
									new Link({
										href: `${hrefOf(ROUTES.packs)}${writePackQuery({ query: owner })}`,
										textContent: `More packs by ${owner}`,
									}),
									...packByline(pack),
								],
							}),
							summary,
							new Row({ append: packChips(pack) }),
						],
					}),
				],
			}),
			...packWarnings(pack),
			tabs,
			...Object.values(panels),
		]);
		if (!hasReadme) openOnMods();

		const compare = listing.then(byKey => {
			const panel = comparePanel(pack, byKey);

			if (!signal.aborted) {
				mods.content(modsPanel(pack, byKey));
				compared.content(panel.panel);
			}

			return panel;
		});

		Promise.all([loadPacks(), compare])
			.then(([packs, { compareWith, offerFrom }]) => {
				if (signal.aborted) return;

				alike = similarPacks(pack, packs);

				similar.content([
					new Meta({ tag: 'p', textContent: 'The packs sharing the most of its mods the index has.' }),
					...alike.map(
						({ other, shared }) =>
							new Stack({
								style: { gap: theme.space.xs },
								append: [
									new Row({
										style: { alignItems: 'center' },
										append: [
											new Meta({ textContent: `shares ${count(shared)} mods` }),
											new Button({
												variant: 'flat',
												textContent: 'Compare',
												title: `What each of ${pack.name} and ${other.name} has that the other does not`,
												onPointerPress: () => {
													compareWith(other);
													tabs.options.selected = 'compare';
												},
											}),
										],
									}),
									packCard(other),
								],
							}),
					),
				]);
				tabs.options.tabs = tabsFor();
				offerFrom(packs);
				// The pack most alike is the likeliest one to set beside it
				if (alike.length > 0) compareWith(alike[0].other);
			})
			.catch(() => {});

		if (!hasReadme) return;

		const entry = { host: pack.host, repo: pack.repo };

		const loadReadme = () =>
			fetchReadme(entry, undefined, signal)
				.then(found => {
					if (signal.aborted) return;

					if (found === undefined) return openOnMods();

					const sources = found.sources ?? readmeSources(entry);
					const prose = new Prose();

					prose.elem.innerHTML = renderReadme(found.markdown, sources, window, [pack.name]);
					words.content(prose);

					const opening = pack.description ? undefined : openingOf(prose.elem);

					if (opening) summary.content(about({ text: opening }));

					const pictures = mayLead(screenshotsOf(found.markdown, sources.raw), prose.elem);

					picture.content(
						leadPicture(pack.name, pictures, url => {
							if (url) liftPicture(prose.elem, url);
							front.elem.classList.toggle(
								'brief',
								!url && prose.elem.textContent.trim().length < LITTLE && !prose.elem.querySelector('img'),
							);
						}),
					);
				})
				.catch(error => {
					if (signal.aborted) return;

					words.content(
						new EmptyState({
							icon: 'triangle-exclamation',
							title: 'The readme did not load',
							message: error.message,
							action: {
								textContent: 'Try again',
								onPointerPress: () => {
									words.content(new EmptyState({ loading: true, title: 'Fetching the readme' }));
									loadReadme();
								},
							},
						}),
					);
				});

		loadReadme();
	}
}
