import { Card, Link, styled, theme } from '@vanilla-bean/components';

import { LOADERS, PACK_FORMATS, packPath, pictureUrl, repositoryUrl } from './search';
import { Chip, Command, Meta, Row, Stack, Title, Warning, about, avatar, count, date } from './ui';

const Mosaic = styled.Component(
	({ colors, radius }) => `
		flex-shrink: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 2px;
		overflow: hidden;
		border-radius: ${radius.md};
		background: ${colors.raised};

		& > * {
			width: 100% !important;
			height: 100% !important;
			border-radius: 0;
		}
	`,
);

/**
 * A pack's picture: its own, when Modrinth shows one, and otherwise the faces the listing picked from its mods, two by
 * two, or the first letter of its name where none of its mods has a face.
 */
export const packFace = (pack, size) =>
	pack.picture || (pack.faces ?? []).length === 0
		? avatar(pack.picture, size, pack.name)
		: new Mosaic({
				style: { width: `${size}px`, height: `${size}px` },
				append: (pack.faces ?? []).map(face => avatar(pictureUrl(face, size), size / 2 - 1)),
			});

/** Where a pack is kept, as a link names it: a repository by its name, a Modrinth modpack as on Modrinth. */
export const packHome = pack => (pack.host === 'modrinth' ? 'on Modrinth' : pack.repo);

/** A modpack read from Modrinth, set apart from the packs read from their source, as Modrinth's mods are in a search. */
export const ON_MODRINTH = { border: `1px dashed ${theme.colors.border}`, backgroundColor: 'transparent' };

const onModrinthChip = pack =>
	pack.host === 'modrinth'
		? [
				new Chip({
					textContent: 'On Modrinth, not from source',
					tooltip: `Read from the .mrpack its author put on Modrinth: ${pack.source ? 'the repository it links holds no pack the index can read' : 'it links no source the index reads'}, so what it installs is what that file says`,
				}),
			]
		: [];

/** Why a pack's mod comes from Modrinth or CurseForge rather than from where its source is. */
export const sourceNote = site =>
	`The index has no jar of theirs from their source, so the jar is the one their author put on ${site}.`;

const SOURCES = [
	['fromModrinth', 'modrinth', 'Modrinth'],
	['fromCurseforge', 'curseforge', 'CurseForge'],
];

/** How many of a pack's mods come from Modrinth or CurseForge, each a chip in that site's color that says why. */
export const sourceChips = pack =>
	SOURCES.flatMap(([field, id, site]) =>
		pack[field] > 0
			? [new Chip({ addClass: id, textContent: `${count(pack[field])} from ${site}`, tooltip: sourceNote(site) })]
			: [],
	);

/** What a player must know before installing a pack: how many of its mods have no jar to be found at all. */
export const packWarnings = pack =>
	pack.missing > 0
		? [
				new Warning({
					textContent: `${count(pack.missing)} of its mods have no jar the index can find: the pack names no Modrinth or CurseForge project and no link for them, so ender import cannot install those.`,
				}),
			]
		: [];

export const packChips = pack => [
	...onModrinthChip(pack),
	...pack.formats.map(format => new Chip({ textContent: PACK_FORMATS[format] ?? format })),
	...(pack.minecraft ? [new Chip({ textContent: `Minecraft ${pack.minecraft}` })] : []),
	...(pack.loader && pack.loader !== 'vanilla' ? [new Chip({ textContent: LOADERS[pack.loader] ?? pack.loader })] : []),
];

export const packStats = pack =>
	[
		pack.stars !== undefined && `${count(pack.stars)} stars`,
		pack.downloads !== undefined && `${count(pack.downloads)} downloads on Modrinth`,
		pack.pushed && `${pack.host === 'modrinth' ? 'last updated' : 'last pushed'} ${date(pack.pushed)}`,
	]
		.filter(Boolean)
		.join(' · ');

/** A command kept to one line, cut short where it is longer: its button copies all of it, and so does selecting it. */
const OneLine = styled(
	Command,
	({ space }) => `
		&:not(pre) {
			position: relative;
			display: block;
			flex: 0 1 auto;
			line-height: 32px;
			padding-block: 0;
			padding-right: calc(32px + ${space.sm});
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;

			& > button {
				/* A button with a tooltip is placed relative by the library, which would leave it past the cut */
				position: absolute !important;
				top: 0;
				right: 0;
				margin: 0;
			}
		}
	`,
);

export const installRow = (pack, ...beside) =>
	new Row({
		append: [new OneLine({ code: pack.install, copyButton: true, attributes: { title: pack.install } }), ...beside],
	});

/** A pack in a list: what it is, how much of it the index has, what to know before installing it, and how. */
export const packCard = pack =>
	new Card(
		pack.host === 'modrinth' ? { style: ON_MODRINTH } : {},
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				packFace(pack, 80),
				new Stack({
					style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.sm },
					append: [
						new Row({
							append: [
								new Link({ href: packPath(pack), append: new Title({ textContent: pack.name }) }),
								new Link({ href: repositoryUrl(pack), target: '_blank', textContent: packHome(pack) }),
								new Meta({ textContent: packStats(pack) }),
							],
						}),
						...about(pack.description ? { text: pack.description } : undefined),
						new Row({
							append: [
								...packChips(pack),
								...sourceChips(pack),
								new Meta({
									textContent: `${count(pack.count)} mods, ${count(pack.matched.length)} of them in the index`,
								}),
							],
						}),
						...packWarnings(pack),
						installRow(pack),
					],
				}),
			],
		}),
	);
