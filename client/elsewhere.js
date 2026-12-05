import { Card, Link, theme } from '@vanilla-bean/components';

import { Chip, Command, Meta, Row, Stack, Title, avatar, count } from './ui';

/**
 * The index's entries and what other sites found, for the ranking to order together: the index's first, then each
 * site's in the order given, as the ranking keeps the order it was given among matches it cannot tell apart, so the mod
 * read from its source comes before one that is not.
 */
export const weave = (entries, ...elsewhere) => [...entries, ...elsewhere.flat()];

/** The newest few game versions a site lists, as the index's cards say the versions a mod's jars declare. */
const newestVersions = (versions, shown = 3) => {
	const released = versions.filter(version => /^\d+\.\d+(\.\d+)?$/.test(version)).toReversed();

	return released.length > shown
		? `${released.slice(0, shown).join(', ')} +${released.length - shown}`
		: released.join(', ');
};

const away = { target: '_blank', attributes: { rel: 'noopener noreferrer' } };

/**
 * A mod found on another site and not in the index, set apart from the index's own: an outlined card naming the site,
 * saying the index has not scanned its jar, with the site's picture, name, description, loaders and versions, its page
 * there, and the line that installs it. `versions` are oldest first, as both sites list them.
 */
export const elsewhereCard = ({ site, page, title, description, icon, downloads, author, loaders, versions, spec }) => {
	const newest = newestVersions(versions ?? []);

	return new Card(
		{ style: { border: `1px dashed ${theme.colors.border}`, backgroundColor: 'transparent' } },
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				avatar(icon || undefined, 80),
				new Stack({
					style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.sm },
					append: [
						new Row({
							append: [
								new Link({ href: page, ...away, append: new Title({ textContent: title }) }),
								new Meta({
									textContent: [
										downloads === undefined ? '' : `${count(downloads)} downloads on ${site}`,
										author ? `by ${author}` : '',
									]
										.filter(Boolean)
										.join(' · '),
								}),
							],
						}),
						...(description ? [new Meta({ tag: 'p', textContent: description })] : []),
						new Row({
							append: [
								new Chip({
									textContent: `On ${site}, not scanned`,
									tooltip: `Not in the index: it links no source the index reads, so its jar is the one its author put on ${site}, and nothing here has looked at what its code can reach`,
								}),
								...(loaders ?? []).map(loader => new Chip({ textContent: loader })),
								...(newest
									? [new Chip({ textContent: newest, tooltip: `The newest Minecraft releases ${site} lists` })]
									: []),
							],
						}),
						new Row({
							append: [
								new Command({ code: `ender add ${spec}`, copyButton: true }),
								new Link({ href: page, ...away, textContent: `Read more on ${site}` }),
							],
						}),
					],
				}),
			],
		}),
	);
};
