import { Link, theme } from '@vanilla-bean/components';
import { hoursOf, namesItsMakers } from 'ender-launcher/played';

import { local } from './local';
import { authorPath } from './search';
import { Meta, Row, Stack } from './ui';

/** Whether a card names the people who made its instance's mods: a client played past the first mark. */
export const showsMakers = instance => instance.type === 'client' && namesItsMakers(instance.playedMs ?? 0);

/** What heads the people who made an instance's mods on its card. */
export const makersLine = (playedMs, authors) =>
	`${hoursOf(playedMs)} hours played. ${authors === 1 ? 'One author of its mods takes support' : `${authors} authors of its mods take support`}:`;

/** The authors of an instance's mods who take support, each with their mods and their links; empty when none does. */
export const madeBy = instance => {
	const panel = new Stack({ style: { gap: theme.space.xs } });

	local
		.support(instance.name)
		.then(({ authors }) => {
			if (authors.length === 0) return;

			panel.content([
				new Meta({ textContent: makersLine(instance.playedMs, authors.length) }),
				...authors.map(
					author =>
						new Row({
							style: { alignItems: 'center' },
							append: [
								new Link({
									href: authorPath({ host: author.host, repo: `${author.owner}/_` }),
									textContent: author.owner,
								}),
								new Meta({ textContent: author.mods.map(repo => repo.split('/')[1]).join(', ') }),
								...author.links.map(
									({ url, label }) =>
										new Link({
											variant: 'raised',
											href: url,
											target: '_blank',
											attributes: { rel: 'noopener noreferrer' },
											textContent: label,
										}),
								),
							],
						}),
				),
			]);
		})
		.catch(error => panel.content(new Meta({ textContent: `Who made its mods did not load: ${error.message}` })));

	return panel;
};
