import { Button, Content, EmptyState, Link, Notify, SectionLabel, View, theme } from '@vanilla-bean/components';

import { loadListing, loadPackPage, loadPacks } from './data';
import { ABOUT_INVITE, DOWNLOADS, installFor, systemOf } from './getEnder';
import { commandRow, downloadSection } from './GetPage';
import { Unread, invitedSpec, readInvite } from './invite';
import { local } from './local';
import { modrinthProjects } from './modrinthProjects';
import { JOIN_TITLE, pageTitle } from './pageTitle';
import { packByline } from './PackPage';
import { ROUTES, hrefOf, navigate } from './route';
import { LOADERS, aboutOf, authorPath, modPath, pictureUrl } from './search';
import {
	Clamped,
	Command,
	Meta,
	Row,
	Stack,
	Title,
	avatar,
	count,
	forLocal,
	forStrangers,
	siteBar,
	siteFooter,
} from './ui';

const away = { target: '_blank', attributes: { rel: 'noopener noreferrer' } };

const paragraph = textContent => new Meta({ tag: 'p', textContent });

/** Where a row of the invite's list leads: the mod's page on the index, else where it is published. */
const linkOf = (row, project) => {
	if (row.indexed) return hrefOf(modPath(row.indexed));
	if (row.modrinth) return `https://modrinth.com/project/${encodeURIComponent(project?.slug ?? row.modrinth)}`;
	if (row.curseforge) {
		return /^\d+$/.test(row.curseforge)
			? `https://www.curseforge.com/projects/${row.curseforge}`
			: `https://www.curseforge.com/minecraft/mc-mods/${encodeURIComponent(row.curseforge)}`;
	}

	return row.url;
};

const KINDS = { resourcepacks: 'resource pack', shaderpacks: 'shader pack' };

/** One thing the pack installs: its picture, its name linking to its page, who made it where the index knows, and what it is. */
const inviteRow = (row, project) => {
	const name = project?.title ?? row.name;
	const href = linkOf(row, project);
	const about = (row.indexed ? aboutOf(row.indexed)?.text : project?.description) ?? row.description;
	const facts = [
		KINDS[row.kind],
		row.optional && (row.default ? 'optional, on until they turn it off' : 'optional, off until they turn it on'),
		!row.indexed && row.modrinth && 'from Modrinth',
		!row.indexed && row.curseforge && 'from CurseForge',
		row.unplaced && 'ender could not find where this is published',
	].filter(Boolean);

	return new Row({
		attributes: { role: 'listitem' },
		style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
		append: [
			avatar(row.indexed ? pictureUrl(row.indexed, 80) : project?.icon, 32, name),
			new Stack({
				style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: '2px' },
				append: [
					new Row({
						style: { gap: theme.space.sm, alignItems: 'baseline' },
						append: [
							href
								? new Link({ href, textContent: name, ...away, style: { fontWeight: 'bold' } })
								: new Title({ tag: 'span', textContent: name }),
							...(row.indexed
								? [
										new Meta({
											append: [
												'by ',
												new Link({
													href: authorPath(row.indexed),
													textContent: row.indexed.repo.split('/')[0],
													...away,
												}),
											],
										}),
									]
								: []),
						],
					}),
					...(about ? [new Clamped({ textContent: about })] : []),
					...(facts.length > 0 ? [new Meta({ textContent: facts.join(' · ') })] : []),
				],
			}),
		],
	});
};

/** The pack's mods, A to Z, then its resource and shader packs, with Modrinth's names for its Modrinth projects once it answers. */
const modList = (pack, signal) => {
	const rows = [...pack.mods, ...pack.extras];
	const list = new Stack({ attributes: { role: 'list', 'aria-label': 'Its mods' }, style: { gap: theme.space.sm } });
	const draw = (projects = new Map()) => {
		const named = rows.map(row => ({ row, project: row.modrinth && projects.get(row.modrinth.toLowerCase()) }));
		const byName = ({ row, project }) => (project?.title ?? row.name).toLowerCase();

		list.content(
			named
				.toSorted((a, b) => Boolean(a.row.kind) - Boolean(b.row.kind) || byName(a).localeCompare(byName(b)))
				.map(({ row, project }) => inviteRow(row, project)),
		);
	};

	draw();
	modrinthProjects(rows.filter(row => row.modrinth && !row.indexed).map(row => row.modrinth))
		.then(found => {
			if (!signal.aborted && found.size > 0) draw(found);
		})
		.catch(() => {});

	return list;
};

/** What the pack plays on, as one line: its game version and its loader. */
const playsOn = pack =>
	`Minecraft ${pack.minecraft}${pack.loader && pack.loader !== 'vanilla' ? ` with ${LOADERS[pack.loader] ?? pack.loader}` : ', with no mod loader'}`;

/**
 * Installing ender, then the one command that imports the pack. `beside` is what sits by that command: Open in ender
 * goes there once ender opens a pack it reads from a gist or repository the index does not list.
 */
export const joinSteps = (spec, { beside = [] } = {}) => {
	const mine = systemOf(navigator.userAgent);
	const install = installFor(mine);

	return [
		forStrangers(
			new Stack({
				style: { gap: theme.space.sm },
				append: [
					new SectionLabel({ level: 2, textContent: 'Get ender' }),
					...(DOWNLOADS[mine] ? downloadSection(mine, 3) : []),
					new SectionLabel({ level: 3, textContent: DOWNLOADS[mine] ? 'Or from a terminal' : `On ${install.label}` }),
					commandRow(install.command),
					new Meta({
						tag: 'p',
						append: [
							new Link({ href: hrefOf(ROUTES.get), textContent: 'Get ender' }),
							' has every other way to install it.',
						],
					}),
				],
			}),
		),
		new Stack({
			style: { gap: theme.space.sm },
			append: [
				new SectionLabel({ level: 2, textContent: 'Then add the pack' }),
				new Row({
					append: [new Command({ code: `ender import ${spec}`, copyButton: true }), ...beside],
				}),
				forLocal(
					new Button({
						icon: 'download',
						textContent: 'Import as an instance',
						onPointerPress: async () => {
							try {
								await local.importPack(spec);
								new Notify({ intent: 'success', content: 'Importing the pack; it is followed on Instances' });
								navigate(ROUTES.instances);
							} catch (error) {
								new Notify({ intent: 'danger', content: `ender could not import it: ${error.message}` });
							}
						},
					}),
				),
				paragraph(
					'Run it in a terminal once ender is installed: it makes an instance of the pack with every mod in it, ready to play from Ender.',
				),
				new Meta({
					tag: 'p',
					append: [
						'Without a terminal, open Ender, then Instances, New instance and From a pack, paste ',
						new Command({ code: spec, copyButton: true }),
						' and press Import.',
					],
				}),
			],
		}),
	];
};

/**
 * The page a shared pack's invite link opens: the pack, read where it is kept, then what ender is for someone who has
 * never heard of it, its download for their system, and the one command that installs the pack.
 */
export default class JoinPage extends View {
	build() {
		const spec = invitedSpec(location.search);
		const heading = new Stack({ style: { gap: theme.space.sm } });
		const mods = new Stack({ style: { gap: theme.space.sm } });

		document.title = pageTitle(JOIN_TITLE);

		this.content([
			siteBar(undefined, { label: 'An invite' }),
			new Content({
				column: 900,
				style: { paddingBlock: theme.space.md },
				append: [
					new Stack({
						style: { gap: theme.space.lg },
						append: [
							heading,
							paragraph(ABOUT_INVITE),
							...(spec
								? [...joinSteps(spec), mods]
								: [
										new EmptyState({
											icon: 'triangle-exclamation',
											title: 'This invite names no pack',
											message:
												'An invite link ends in ?pack= and a gist or a GitHub repository, as ender export --gist prints it. Ask whoever sent it for the link again.',
										}),
									]),
						],
					}),
					siteFooter(),
				],
			}),
		]);

		heading.content(new Title({ tag: 'h1', textContent: JOIN_TITLE, style: { margin: 0 } }));

		if (!spec) return;

		mods.content(new EmptyState({ loading: true, title: `Reading ${spec}` }));
		this.readPack(spec, heading, mods);
	}

	async readPack(spec, heading, mods) {
		const { signal } = this;
		const listing = await loadListing().catch(() => []);
		const listed = async repo => {
			const packs = await loadPacks().catch(() => []);
			const found = packs.find(pack => pack.host === 'github' && pack.repo.toLowerCase() === repo.toLowerCase());

			return found ? loadPackPage('github', found.repo) : undefined;
		};

		try {
			const pack = await readInvite(spec, { listing, listed });

			if (signal.aborted) return;

			heading.content([
				new Meta({ textContent: 'You are invited to play' }),
				new Title({ tag: 'h1', textContent: pack.name ?? spec, style: { margin: 0 } }),
				new Row({ append: [new Meta({ textContent: playsOn(pack) }), ...packByline(pack)] }),
				...(pack.summary ? [paragraph(pack.summary)] : []),
			]);
			mods.content([
				new SectionLabel({ level: 2, textContent: `Its mods (${count(pack.mods.length)})` }),
				...(pack.format === 'curseforge'
					? [paragraph('A CurseForge manifest names each mod by its project number alone; ender finds the rest.')]
					: []),
				modList(pack, signal),
			]);
		} catch (error) {
			if (signal.aborted) return;

			mods.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: 'Its mods cannot be listed here',
					message:
						error instanceof Unread
							? error.message
							: `Reading ${spec} failed: ${error.message}. The command above reads it all the same.`,
				}),
			);
		}
	}
}
