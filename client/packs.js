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

/** A pack's picture: the faces the listing picked from its mods, two by two. */
export const packFace = (pack, size) =>
	new Mosaic({
		style: { width: `${size}px`, height: `${size}px` },
		append: (pack.faces ?? []).map(face => avatar(pictureUrl(face, size), size / 2 - 1)),
	});

/**
 * What a player should know before installing a pack: how many of its mods come from Modrinth or CurseForge rather
 * than from where their source is, and how many have no jar to be found at all.
 */
export const packWarnings = pack => [
	...[
		[pack.fromModrinth, 'Modrinth'],
		[pack.fromCurseforge, 'CurseForge'],
	].flatMap(([from, site]) =>
		from > 0
			? [
					new Warning({
						textContent: `${count(from)} of its mods come from ${site}: the index has no jar of theirs from their source, so the jar is the one their author put on ${site}.`,
					}),
				]
			: [],
	),
	...(pack.missing > 0
		? [
				new Warning({
					textContent: `${count(pack.missing)} of its mods have no jar the index can find: the pack names no Modrinth or CurseForge project and no link for them, so ender import cannot install those.`,
				}),
			]
		: []),
];

export const packChips = pack => [
	...pack.formats.map(format => new Chip({ textContent: PACK_FORMATS[format] ?? format })),
	...(pack.minecraft ? [new Chip({ textContent: `Minecraft ${pack.minecraft}` })] : []),
	...(pack.loader && pack.loader !== 'vanilla' ? [new Chip({ textContent: LOADERS[pack.loader] ?? pack.loader })] : []),
];

export const packStats = pack =>
	[pack.stars !== undefined && `${count(pack.stars)} stars`, pack.pushed && `last pushed ${date(pack.pushed)}`]
		.filter(Boolean)
		.join(' · ');

export const installRow = (pack, ...beside) =>
	new Row({
		append: [new Command({ code: pack.install, copyButton: true }), ...beside],
	});

/** A pack in a list: what it is, how much of it the index has, what to know before installing it, and how. */
export const packCard = pack =>
	new Card(
		{},
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				packFace(pack, 80),
				new Stack({
					style: { flex: '1', minWidth: '0', gap: theme.space.sm },
					append: [
						new Row({
							append: [
								new Link({ href: packPath(pack), append: new Title({ textContent: pack.name }) }),
								new Link({ href: repositoryUrl(pack), target: '_blank', textContent: pack.repo }),
								new Meta({ textContent: packStats(pack) }),
							],
						}),
						...about(pack.description ? { text: pack.description } : undefined),
						new Row({
							append: [
								...packChips(pack),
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
