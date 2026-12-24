import {
	Button,
	Card,
	Component,
	Content,
	EmptyState,
	Input,
	Link,
	Notify,
	Select,
	Tabs,
	Toolbar,
	View,
	debounce,
	styled,
	theme,
} from '@vanilla-bean/components';
import { HOSTS, providerOf, rank, requiredIds } from 'ender-launcher/rank';
import { ownerName } from 'ender-launcher/support';
import { licenseOf } from './license';

import { collection } from './collection';
import { collectButton, installControls, instancePicker } from './controls';
import { NarrowOnly, instancePanel } from './instancePanel';
import { loadListing, loadModrinthIds, loadThemes, loadVersions } from './data';
import { weave } from './elsewhere';
import * as curseforge from './curseforgeSearch';
import { asEntry, listedKeys, modrinthCard, modrinthHits, notIndexed } from './modrinthSearch';
import { local } from './local';
import {
	BUILT_FROM_SOURCE,
	asksElsewhere,
	AVOIDABLE,
	avoidLabel,
	LEVELS,
	byLevel,
	guideOf,
	findingLabel,
	secretsSentence,
	INDEX,
	LOADERS,
	RELEASED,
	SIDES,
	SORTS,
	authorPath,
	lineUrl,
	tagPath,
	collectionKey,
	fittingVersions,
	installCommand,
	loadersOf,
	modPath,
	pictureUrl,
	readQuery,
	recordUrl,
	refine,
	releaseUrl,
	releasesUrl,
	repositoryUrl,
	aboutOf,
	screenshotsOf,
	supportOf,
	titleOf,
	writeQuery,
} from './search';
import {
	Chip,
	Command,
	Meta,
	Row,
	Stack,
	Title,
	Warning,
	about,
	avatar,
	count,
	date,
	fetchReadme,
	findingsPath,
	siteBar,
	loadJson,
	screenshots,
	siteFooter,
	supportButton,
} from './ui';
import { ROUTES, hrefOf } from './route';

const PAGE_SIZE = 25;

// The build below names its theme filter theme, so the spacing is taken from the theme here
const { space } = theme;

/** The filters past the first row: always shown on a wide screen, folded on a phone until asked for. */
const MoreFilters = styled.Component(
	({ media, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.xs};

		@media ${media.phone} {
			&.folded {
				display: none;
			}
		}
	`,
);

/** The search and, on a screen wide enough, the instance panel beside it, each scrolling on its own. */
const Beside = styled.Component(
	() => `
		display: flex;
		flex: 1;
		min-height: 0;
	`,
);

/** What holds the search beside the panel, so the search's centered column is measured against its own width. */
const SearchSide = styled.Component(
	() => `
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	`,
);

const PhoneOnly = styled(
	Button,
	({ media }) => `
		flex: none;

		@media ${media.wide} {
			&.vbc-button {
				display: none;
			}
		}
	`,
);

const filtersLabel = ({ side, released, host, sort, avoid, support, tag, starred }, folded = true) => {
	const active = [side, released, host, sort !== 'best', avoid.length > 0, support, tag, starred].filter(
		Boolean,
	).length;
	const verb = folded ? 'Show filters' : 'Hide filters';

	return active > 0 ? `${verb} (${active})` : verb;
};

// Typing anywhere searches, except into a field, whose keys are its own
const isTypingInField = target =>
	target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

/** The first way its author takes support, named; the mod's page lists every one. */
const supportLink = entry => {
	const [first, ...rest] = supportOf(entry);

	if (first === undefined) return [];

	return [
		supportButton({
			...first,
			text: 'Support',
			tooltip: `Support the author on ${first.label}${rest.length > 0 ? `, or ${rest.length} other ${rest.length === 1 ? 'way' : 'ways'} on its page` : ''}`,
		}),
	];
};

/** A mod's record and its readme's screenshots, asked for once a page however often its card opens. */
const opened = new Map();

const detailsOf = entry => {
	const key = collectionKey(entry);

	if (!opened.has(key)) {
		const loading = loadJson(recordUrl(entry)).then(async record => {
			const readme = await fetchReadme(entry, record.readme);

			return { record, shots: readme ? screenshotsOf(readme.markdown, readme.sources.raw) : [] };
		});

		opened.set(key, loading);
		loading.catch(() => opened.delete(key));
	}

	return opened.get(key);
};

const needs = (entry, record, entries, fits) => {
	const latest = (record.releases ?? []).find(release => release.tag === entry.latest?.tag);
	const ids = requiredIds((latest?.assets ?? []).flatMap(asset => asset.mods ?? []));

	if (ids.length === 0) return [];

	const named = ids.map(id => {
		const provider = providerOf(id, entries, entry, fits);

		return provider
			? new Link({ href: hrefOf(modPath(provider)), textContent: titleOf(provider), tooltip: provider.repo })
			: missingName(entry, id);
	});

	return [
		new Meta({ tag: 'div', append: ['Needs ', ...named.flatMap((name, at) => (at === 0 ? [name] : [', ', name]))] }),
	];
};

/** A needed mod no indexed repository can be trusted for: linked to its source when that is known, else named. */
const missingName = (entry, id) => {
	const source = entry.missing?.find(found => found.id === id)?.source;

	return source
		? new Link({
				href: lineUrl(source),
				target: '_blank',
				textContent: id,
				tooltip: `Not in the index; its source is ${source}`,
			})
		: new Component({ tag: 'span', textContent: id, title: 'No indexed repository can be trusted to provide it' });
};

/** What an opened card adds: the readme's pictures, the dates and license, and what the latest release needs. */
const cardDetails = (entry, entries, { minecraft, loader }, cautions) => {
	const title = titleOf(entry);
	const details = new Stack({
		style: { gap: theme.space.sm, marginTop: theme.space.md },
		append: new Meta({ textContent: `Reading ${title}'s record and readme` }),
	});

	detailsOf(entry)
		.then(({ record, shots }) =>
			details.content([
				...cautions.map(({ text }) => new Warning({ textContent: text })),
				...screenshots(title, shots),
				new Row({
					style: { columnGap: theme.space.md },
					append: [
						...[
							entry.latest?.published && `released ${date(entry.latest.published)}`,
							record.created && `created ${date(record.created)}`,
							record.pushed && `last pushed ${date(record.pushed)}`,
						]
							.filter(Boolean)
							.map(textContent => new Meta({ tag: 'span', textContent })),
						...licenseOf(entry, record.license),
						new Meta({ tag: 'span', textContent: SIDES[entry.environment ?? 'both'] }),
					],
				}),
				...needs(entry, record, entries, { minecraft, loader }),
				new Link({ href: hrefOf(modPath(entry)), textContent: `Everything about ${title}` }),
			]),
		)
		.catch(error => details.content(new Warning({ textContent: `${title}'s record did not load: ${error.message}` })));

	return details;
};

/** Why a result may not be the mod it looks like, each as a chip's label and the sentence behind it. */
const cautionsOf = (entry, { sharing, unproven }) =>
	[
		unproven && {
			label: 'few stars',
			text: `Few stars, and ${unproven}. Any jar can claim a mod's name: make sure this is the one you mean`,
		},
		sharing && { label: 'possible duplicate', text: `It ${sharing}: check you have the one you mean` },
		entry.latest?.knownBad?.length > 0 && {
			label: 'known bad',
			text: `A jar of its newest release is on the index's known-bad list: ${entry.latest.knownBad.join('; ')}`,
			alarm: true,
		},
		entry.latest?.secrets?.length > 0 && {
			label: 'names secrets',
			text: secretsSentence(entry.latest.secrets),
			alarm: true,
		},
		entry.latest?.gained?.length > 0 && {
			label: `new: ${entry.latest.gained.map(findingLabel).join(', ')}`,
			text: `Found in its newest release, ${entry.latest.tag}, and not in the release before it`,
		},
		entry.replaced && { label: 'jar changed', text: 'A jar in one of its releases was changed after publishing' },
		entry.fromSource && { label: 'no built release', text: BUILT_FROM_SOURCE },
	].filter(Boolean);

/** A card's edge: danger for what no mod has a reason to do, the warning color for any other caution. */
const accentOf = cautions => {
	if (cautions.some(({ alarm }) => alarm)) return theme.colors.danger;

	return cautions.length > 0 ? theme.colors.warning : undefined;
};

/** A click on a card's own surface, not on a link, a button, a command to select, or after selecting text. */
const opensCard = event =>
	!event.target.closest('a, button, input, select, code, pre, .vbc-button') && !getSelection()?.toString();

const THEMES_SHOWN = 4;

/** Its first themes, each leading to every mod of that theme: here, in place, and to a new tab by its address. */
const themeChips = (entry, pickTheme) =>
	(entry.tags ?? []).slice(0, THEMES_SHOWN).map(
		tag =>
			new Link({
				href: tagPath(tag),
				tooltip: `Every mod the index gave the theme ${tag}`,
				append: new Chip({ textContent: tag }),
				onPointerPress: event => {
					if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return;

					event.preventDefault();
					pickTheme(tag);
				},
			}),
	);

/** A repository's name in two parts: its owner, to every mod of theirs here, and the rest, to its host. */
const repositoryLinks = entry => {
	const host = entry.host ?? 'github';
	const owner = ownerName(entry);

	return new Component({
		tag: 'span',
		append: [
			new Link({ href: authorPath(entry), textContent: owner, tooltip: `Every mod of ${owner}'s in the index` }),
			'/',
			new Link({
				href: repositoryUrl(entry),
				target: '_blank',
				textContent: entry.repo.slice(owner.length + 1),
				tooltip: `Its repository on ${HOSTS[host]}`,
			}),
		],
	});
};

const resultCard = ({ entry, sharing, unproven, author }, versions, state, entries, open, pickTheme) => {
	const { minecraft } = state;
	const title = titleOf(entry);
	const fitting = fittingVersions(entry, versions, { minecraft });
	const command = installCommand(entry);
	const capabilities = entry.latest?.capabilities ?? [];

	const key = collectionKey(entry);
	const cautions = cautionsOf(entry, { sharing, unproven });
	const toggle = new Button({
		variant: 'flat',
		icon: 'chevron-down',
		textContent: 'Show details',
		attributes: { 'aria-expanded': 'false' },
		onPointerPress: () => setOpen(!open.has(key)),
	});
	let details;

	const card = new Card(
		{
			accent: accentOf(cautions),
			onPointerPress: event => opensCard(event) && setOpen(!open.has(key)),
		},
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				avatar(pictureUrl(entry, 160), 80),
				new Stack({
					style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.sm },
					append: [
						new Link({
							href: hrefOf(modPath(entry)),
							style: { alignSelf: 'flex-start' },
							append: new Title({ textContent: title }),
						}),
						new Meta({
							append: [
								repositoryLinks(entry),
								new Component({
									tag: 'span',
									textContent: ` · ${[
										`${count(entry.stars ?? 0)} stars`,
										entry.downloads === undefined ? '' : `${count(entry.downloads)} downloads`,
										entry.usedBy ? `used by ${count(entry.usedBy)}` : '',
										author ? `by the author of ${author}` : '',
									]
										.filter(Boolean)
										.join(' · ')}`,
									title:
										'Downloads are those its host counts for the releases the index read; used by counts the indexed mods that require it',
								}),
							],
						}),
						...about(aboutOf(entry)),
						new Row({
							append: [
								...cautions.map(
									({ label, text, alarm }) =>
										new Chip({ addClass: alarm ? 'alarm' : 'finding', textContent: label, tooltip: text }),
								),
								...loadersOf(entry).map(loader => new Chip({ textContent: loader })),
								...themeChips(entry, pickTheme),
								...(fitting.versions.length > 0
									? [
											new Chip({
												textContent: `${fitting.versions.join(', ')}${fitting.more > 0 ? ` +${fitting.more}` : ''}`,
												tooltip: 'The newest Minecraft releases its jars declare',
											}),
										]
									: []),
								...byLevel([...capabilities, ...(entry.latest?.warnings ?? [])]).map(
									name =>
										new Chip({
											addClass: guideOf(name).level,
											textContent: guideOf(name).label,
											tooltip: [LEVELS[guideOf(name).level], guideOf(name).meaning].filter(Boolean).join(': '),
										}),
								),
							],
						}),
						new Row({
							append: [
								new Command({ code: command, copyButton: true }),
								collectButton(entry),
								...installControls(entry),
								...supportLink(entry),
								minecraft
									? new Link({ href: releasesUrl(entry), target: '_blank', textContent: 'Releases' })
									: new Link({ href: releaseUrl(entry), target: '_blank', textContent: `Release ${entry.latest.tag}` }),
								toggle,
							],
						}),
					],
				}),
			],
		}),
	);
	function setOpen(opening) {
		if (opening) open.add(key);
		else open.delete(key);

		details ??= cardDetails(entry, entries, state, cautions);
		if (opening && !details.elem.isConnected) card.append(details);
		details.elem.style.display = opening ? '' : 'none';
		toggle.options.icon = opening ? 'chevron-up' : 'chevron-down';
		toggle.options.textContent = opening ? 'Hide details' : 'Show details';
		toggle.elem.setAttribute('aria-expanded', String(opening));
	}

	if (open.has(key)) setOpen(true);

	return card;
};

export default class SearchPage extends View {
	build() {
		const state = readQuery(location.search);
		let entries;
		let versions = [];
		let shown = PAGE_SIZE;
		let ranked = [];
		// What Modrinth and CurseForge found for the search they were asked, as entries the ranking weaves in
		let elsewhere = { asked: undefined, modrinth: [], curseforge: [] };
		let listed;
		let established;
		const open = new Set();

		const results = new Stack({ append: new EmptyState({ loading: true, title: 'Loading the index' }) });
		const status = new Meta();
		const more = new Button({
			variant: 'flat',
			textContent: 'Show more',
			style: { display: 'none', alignSelf: 'center' },
			onPointerPress: () => showMore(),
		});

		const cardOf = found => {
			if (found.entry.modrinthHit) return modrinthCard(found.entry.modrinthHit);
			if (found.entry.curseforgeProject) return curseforge.curseforgeCard(found.entry.curseforgeProject);

			return resultCard(found, versions, state, entries, open, pickTheme);
		};

		const draw = () => {
			if (entries === undefined) return;

			results.content(
				ranked.length > 0
					? ranked.slice(0, shown).map(cardOf)
					: new EmptyState({
							icon: 'magnifying-glass',
							title: 'No mods match',
							message: state.starred
								? 'Only mods you starred on GitHub are shown: star one on its page, or take the Starred filter off'
								: 'Every word has to appear in a mod id, name or description, and its jars have to fit the filters',
						}),
			);
			more.elem.style.display = ranked.length > shown ? '' : 'none';
		};

		const render = () => {
			if (entries === undefined) return;

			history.replaceState(null, '', `${location.pathname}${writeQuery(state)}${location.hash}`);

			const weaving = asksElsewhere(state);
			const asked = elsewhereQuestion();

			ranked = refine(
				rank(
					weaving && elsewhere.asked === asked ? weave(entries, elsewhere.modrinth, elsewhere.curseforge) : entries,
					state.query,
					state,
				),
				{
					...state,
					starredKeys: state.starred ? local.starred : undefined,
				},
			);

			const bestOrder = state.query.trim() ? 'best match first' : 'most relied on first';
			const order = state.sort === 'best' ? bestOrder : SORTS[state.sort].toLowerCase();
			const fromModrinth = ranked.filter(found => found.entry.modrinthHit).length;
			const fromCurseforge = ranked.filter(found => found.entry.curseforgeProject).length;
			const fromElsewhere = [
				...(fromModrinth > 0 ? [`${count(fromModrinth)} from Modrinth`] : []),
				...(fromCurseforge > 0 ? [`${count(fromCurseforge)} from CurseForge`] : []),
			];

			status.content([
				...removable('author', `by ${state.author?.replace(/^github:/, '')}`, 'Show every author again'),
				...removable('tag', `themed ${state.tag}`, 'Show every theme again'),
				`${count(ranked.length - fromModrinth - fromCurseforge)} of ${count(entries.length)} indexed repositories${fromElsewhere.map(said => ` and ${said}`).join('')}, ${order}`,
				...(state.elsewhere && state.query.trim() && !weaving
					? [
							new Meta({
								textContent:
									': Modrinth and CurseForge are left out while a sort or filter only the index can answer is on',
							}),
						]
					: []),
			]);
			draw();

			if (weaving && elsewhere.asked !== asked) askElsewhere(asked);
		};

		/** The question Modrinth and CurseForge are asked for this search: its words, game version and loader. */
		function elsewhereQuestion() {
			return JSON.stringify([state.query.trim(), state.minecraft, state.loader]);
		}

		/**
		 * Modrinth and CurseForge asked a pause after the typing stops, their answers woven in only while it is still the
		 * question; either not answering leaves the other's.
		 */
		const askElsewhere = debounce(asked => {
			if (asked !== elsewhereQuestion()) return;

			Promise.all([
				Promise.all([modrinthHits(state.query, state), loadModrinthIds()]).catch(() => [[], {}]),
				curseforge.curseforgeNamed(state.query).catch(() => undefined),
			]).then(([[hits, ids], named]) => {
				if (this.signal.aborted || asked !== elsewhereQuestion()) return;

				listed ??= listedKeys(entries);
				established ??= curseforge.establishedNames(entries);

				const found = notIndexed(hits, ids, listed);
				const kept =
					named && curseforge.fitsAsked(named, state) && !curseforge.shownAlready(named, established, hits)
						? [curseforge.asEntry(named, state)]
						: [];

				elsewhere = { asked, modrinth: found.map(hit => asEntry(hit, state)), curseforge: kept };
				render();
			});
		}, 300);

		/** A filter set from a link, shown with the count and taken off from there. */
		function removable(key, label, tooltip) {
			if (!state[key]) return [];

			return [
				new Button({
					variant: 'flat',
					icon: 'xmark',
					textContent: label,
					tooltip,
					onPointerPress: () => {
						state[key] = undefined;
						if (key === 'tag') theme.options.value = '';
						restart();
					},
				}),
			];
		}

		function pickTheme(tag) {
			state.tag = tag;
			theme.options.value = tag;
			restart();
			scrolling.elem.scrollTo?.({ top: 0, behavior: 'smooth' });
		}

		const showMore = () => {
			if (ranked.length <= shown) return;

			shown += PAGE_SIZE;
			draw();
		};

		const restart = () => {
			shown = PAGE_SIZE;
			labelFolding();
			render();
		};

		const search = new Input({
			type: 'search',
			value: state.query,
			placeholder: 'Search mods: lithium, fabric api, backpacks',
			attributes: { 'aria-label': 'Search mods' },
			style: { flex: '1', minWidth: '12em', width: 'auto' },
			onInput: debounce(({ target: { value } }) => {
				state.query = value;
				restart();
			}, 150),
		});

		const minecraft = new Select({
			options: [{ label: 'Any Minecraft', value: '' }, ...(state.minecraft ? [state.minecraft] : [])],
			value: state.minecraft ?? '',
			style: { width: 'auto' },
			attributes: { 'aria-label': 'Minecraft' },
			onChange: ({ target: { value } }) => {
				state.minecraft = value || undefined;
				restart();
			},
		});

		const loader = new Tabs({
			variant: 'segmented',
			style: { maxWidth: '100%', overflowX: 'auto' },
			tabs: [{ id: 'any', label: 'Any' }, ...Object.entries(LOADERS).map(([id, label]) => ({ id, label }))],
			selected: state.loader ?? 'any',
			onChange: ({ value }) => {
				state.loader = value === 'any' ? undefined : value;
				restart();
			},
		});

		const choice = (key, choices, any, named) =>
			new Select({
				options: [{ label: any, value: '' }, ...Object.entries(choices).map(([value, label]) => ({ label, value }))],
				value: state[key] ?? '',
				style: { width: 'auto' },
				attributes: { 'aria-label': named },
				onChange: ({ target: { value } }) => {
					state[key] = value || undefined;
					restart();
				},
			});

		const theme = new Select({
			options: [{ label: 'Any theme', value: '' }, ...(state.tag ? [state.tag] : [])],
			value: state.tag ?? '',
			style: { width: 'auto' },
			attributes: { 'aria-label': 'Theme' },
			onChange: ({ target: { value } }) => {
				state.tag = value || undefined;
				restart();
			},
		});

		loadThemes().then(themes => {
			theme.options.options = [
				{ label: 'Any theme', value: '' },
				...themes.map(({ tag, count: held }) => ({ label: `${tag} (${count(held)})`, value: tag })),
				...(state.tag && !themes.some(found => found.tag === state.tag) ? [state.tag] : []),
			];
			theme.options.value = state.tag ?? '';
		});

		const sort = new Select({
			options: Object.entries(SORTS).map(([value, label]) => ({ label, value })),
			value: state.sort,
			style: { width: 'auto' },
			attributes: { 'aria-label': 'Sort by' },
			onChange: ({ target: { value } }) => {
				state.sort = value;
				restart();
			},
		});

		const supporting = new Button({
			variant: 'chip',
			icon: 'heart',
			textContent: 'Takes support',
			tooltip: 'Only mods whose author says how to support them',
			pressed: state.support,
			onPointerPress: () => {
				state.support = !state.support;
				supporting.options.pressed = state.support;
				restart();
			},
		});

		const starring = new Button({
			variant: 'chip',
			icon: 'star',
			textContent: 'Starred',
			tooltip: 'Only mods you starred on GitHub',
			style: { display: 'none' },
			pressed: state.starred,
			onPointerPress: () => {
				state.starred = !state.starred;
				starring.options.pressed = state.starred;
				restart();
			},
		});

		/** Offered once ender web has said what the player starred, or said why it cannot. */
		const showStars = () => {
			if (local.starred === undefined && local.starsError === undefined) return;

			starring.elem.style.display = '';
			starring.options.disabled = local.starred === undefined;
			if (local.starsError) starring.elem.title = local.starsError;
			if (state.starred) render();
		};

		const elsewhereChip = new Button({
			variant: 'chip',
			icon: 'magnifying-glass',
			textContent: 'Modrinth and CurseForge too',
			tooltip:
				"Weave in what Modrinth's search finds, and the CurseForge mod a search names, that the index has not got, set apart as not scanned, while no filter only the index can answer is on",
			pressed: state.elsewhere,
			onPointerPress: () => {
				state.elsewhere = !state.elsewhere;
				elsewhereChip.options.pressed = state.elsewhere;
				restart();
			},
		});

		const avoiding = new Row({
			append: [
				elsewhereChip,
				supporting,
				starring,
				new Meta({ textContent: 'Hide what' }),
				...Object.keys(AVOIDABLE).map(capability => {
					const chip = new Button({
						variant: 'chip',
						textContent: avoidLabel(capability),
						tooltip: AVOIDABLE[capability],
						pressed: state.avoid.includes(capability),
						onPointerPress: () => {
							state.avoid = state.avoid.includes(capability)
								? state.avoid.filter(avoided => avoided !== capability)
								: [...state.avoid, capability];
							chip.options.pressed = state.avoid.includes(capability);
							restart();
						},
					});

					return chip;
				}),
				new Link({ href: findingsPath(), textContent: 'What these mean' }),
			],
		});

		const versionList = loadVersions().catch(error => {
			// A background load, not a press: the corner stack
			new Notify({
				intent: 'warning',
				content: `Mojang's version list did not load (${error.message}), so results do not say which versions they fit`,
				anchor: false,
			});

			return [];
		});

		Promise.all([loadListing(), versionList])
			.then(([listing, released]) => {
				if (this.signal.aborted) return;

				entries = listing;
				versions = released;
				minecraft.options.options = [
					{ label: 'Any Minecraft', value: '' },
					...new Set([...(state.minecraft ? [state.minecraft] : []), ...released]),
				];
				minecraft.options.value = state.minecraft ?? '';
				render();
			})
			.catch(error => {
				if (this.signal.aborted) return;

				results.content(
					new EmptyState({
						icon: 'triangle-exclamation',
						title: 'The index did not load',
						message: `${INDEX}/search.json: ${error.message}`,
						action: { textContent: 'Try again', onPointerPress: () => this.render() },
					}),
				);
			});

		collection.subscribe(() => draw(), this.signal);
		local.subscribe(() => draw(), this.signal);

		const localBar = new Row();

		local.subscribe(showStars, this.signal);

		local.ready().then(available => {
			if (!available || this.signal.aborted) return;

			local.loadStars();

			localBar.content([new Meta({ textContent: 'Installing into' }), instancePicker()]);
			local.loadAccount().then(() => {
				if (local.login && !this.signal.aborted)
					localBar.append(new Link({ href: hrefOf(ROUTES.mine), textContent: 'Your mods' }));
			});

			// Filters follow the instance, so what is offered is what it can load
			const chosen = local.instances.find(instance => instance.name === local.selected);

			if (chosen && !state.minecraft && !state.loader) {
				state.minecraft = chosen.minecraft;
				state.loader = chosen.loader?.type in LOADERS ? chosen.loader.type : undefined;
				minecraft.options.value = state.minecraft;
				loader.options.selected = state.loader ?? 'any';
				restart();
			}
		});

		const moreFilters = new MoreFilters({
			addClass: 'folded',
			append: [
				new Toolbar({
					gap: 8,
					style: { margin: `${space.xs} 0` },
					append: [
						choice('side', SIDES, 'Any side', 'Side'),
						choice('released', RELEASED, 'Released any time', 'Released'),
						choice('host', HOSTS, 'Any host', 'Host'),
						theme,
						sort,
					],
				}),
				avoiding,
			],
		});

		const foldButton = new PhoneOnly({
			variant: 'flat',
			icon: 'sliders',
			textContent: filtersLabel(state),
			onPointerPress: () => {
				moreFilters.toggleClass('folded');
				labelFolding();
			},
		});

		const labelFolding = () => (foldButton.options.textContent = filtersLabel(state, moreFilters.hasClass('folded')));

		const scrolling = new Content({
			column: 900,
			style: { paddingBlock: space.md },
			append: [
				new Meta({
					tag: 'p',
					textContent:
						'Minecraft mods found where their source lives. Every jar here came from the releases of its own repository and was scanned by ender: what its code can reach is a finding, not a verdict.',
				}),
				new Toolbar({
					style: { margin: `${space.md} 0 ${space.xs}` },
					append: [search, minecraft, loader, foldButton],
				}),
				moreFilters,
				new NarrowOnly({ append: localBar }),
				status,
				new Stack({ style: { marginTop: space.md }, append: [results, more] }),
				siteFooter(),
			],
		});

		// The next page loads as the reader nears the end, a screen ahead, so the button is only met when nothing does
		const nearTheEnd = new IntersectionObserver(([seen]) => seen.isIntersecting && showMore(), {
			root: scrolling.elem,
			rootMargin: '0px 0px 100% 0px',
		});

		nearTheEnd.observe(more.elem);
		this.signal.addEventListener('abort', () => nearTheEnd.disconnect());

		this.content([
			siteBar('mods'),
			new Beside({ append: [new SearchSide({ append: scrolling }), instancePanel(this.signal)] }),
		]);

		search.elem.focus();

		document.addEventListener(
			'keydown',
			event => {
				if (isTypingInField(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;

				if (event.key === '/') event.preventDefault();
				if (event.key === '/' || event.key.length === 1) search.elem.focus();
			},
			{ signal: this.signal },
		);
	}
}
