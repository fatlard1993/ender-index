import { Component, Link } from '@vanilla-bean/components';

import { loadCrashes } from './data';
import { collectionKey } from './search';
import { Meta, Warning } from './ui';

/** As src/crashes.js keeps it: how many players a report needs before a page says so. */
const SHOWN_FROM = 3;

const open = (crashes, subject) => {
	const tracking = crashes.tracking?.[subject];
	const players = (subject.includes(' + ') ? crashes.pairs : crashes.mods)?.[subject]?.players.length ?? 0;

	return tracking && !tracking.closed && players >= SHOWN_FROM ? { players, url: tracking.url } : undefined;
};

/**
 * What ender players reported of a mod's crashes, as its tracking issues on the index keep it: crashing with it, and
 * crashing with it beside another mod. Only what is still open and reported by enough players; undefined for none.
 */
export const reportedCrashes = (crashes, key) => {
	const alone = open(crashes, key);
	const together = Object.keys(crashes.pairs ?? {})
		.filter(pair => pair.split(' + ').includes(key))
		.map(pair => ({ other: pair.split(' + ').find(each => each !== key), ...open(crashes, pair) }))
		.filter(pair => pair.url);

	return alone || together.length > 0 ? { alone, together } : undefined;
};

const players = count => (count === 1 ? '1 ender player' : `${count} ender players`);

/**
 * A mod's reported crashes on its page, said to be players' reports and kept apart from what it declares it clashes
 * with; empty until the counts load, and when there are none.
 */
export const crashReports = entry => {
	const holder = new Component({ tag: 'div' });

	loadCrashes()
		.then(crashes => {
			const reported = reportedCrashes(crashes, collectionKey(entry));

			if (!reported) return;

			holder.content(
				new Warning({
					append: [
						...(reported.alone
							? [
									`${players(reported.alone.players)} reported crashing with it. `,
									new Link({ href: reported.alone.url, target: '_blank', textContent: 'The reports, on GitHub' }),
								]
							: []),
						...reported.together.map(
							pair =>
								new Meta({
									tag: 'div',
									append: [
										`${players(pair.players)} reported it crashing beside ${pair.other}. `,
										new Link({ href: pair.url, target: '_blank', textContent: 'The reports' }),
									],
								}),
						),
						new Meta({
							tag: 'div',
							textContent:
								"Players' reports from ender crash --share, not what the mod declares; ender crash names the fix for a crash of your own.",
						}),
					],
				}),
			);
		})
		.catch(() => {});

	return holder;
};
