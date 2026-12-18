import { Link, theme } from '@vanilla-bean/components';
import { ENDER_REPOSITORY, hoursOf, namesItsMakers } from 'ender-launcher/played';

import { starButton } from './controls';
import { local } from './local';
import { authorPath } from './search';
import { Meta, Row, Stack, supportButton } from './ui';

/** Whether a card names the people who made its instance's mods: a client played past the first mark. */
export const showsMakers = instance => instance.type === 'client' && namesItsMakers(instance.playedMs ?? 0);

/** What heads the people who made an instance's mods on its card. */
export const makersLine = (playedMs, authors) =>
	`${hoursOf(playedMs)} hours played. ${authors === 1 ? 'One author of its mods takes support' : `${authors} authors of its mods take support`}:`;

const ENDER = { host: 'github', repo: ENDER_REPOSITORY };

/** How a check-in asks for a star on ender: a button where ender can star for the player, else a link to GitHub. */
export const enderStarAsk = ({ starred, canStar }) => {
	if (starred) return 'none';

	return canStar ? 'button' : 'link';
};

/** A check-in's ask for a star on ender, under who made the instance's mods; nothing once the player has given one. */
const starEnder = () => {
	const ask = enderStarAsk({ starred: local.isStarred(ENDER), canStar: local.canStar(ENDER) });

	if (ask === 'none') return [];

	return [
		new Row({
			style: { alignItems: 'center' },
			append: [
				new Meta({ textContent: 'A star on GitHub helps other players find ender.' }),
				...(ask === 'button'
					? starButton(ENDER)
					: [new Link({ href: `https://github.com/${ENDER_REPOSITORY}`, textContent: 'Star ender on GitHub' })]),
			],
		}),
	];
};

/**
 * The authors of an instance's mods who take support, each with their mods and their links, then a star for ender
 * itself; only the star when no author takes support.
 */
export const madeBy = instance => {
	const panel = new Stack({ style: { gap: theme.space.xs }, append: starEnder() });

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
								...author.links.map(supportButton),
							],
						}),
				),
				...starEnder(),
			]);
		})
		.catch(error =>
			panel.content([new Meta({ textContent: `Who made its mods did not load: ${error.message}` }), ...starEnder()]),
		);

	return panel;
};
