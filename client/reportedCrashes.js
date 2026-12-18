import { Component, Link } from '@vanilla-bean/components';

import { playersCount as players, reportedCrashes } from './crashesReported';
import { loadCrashes } from './data';
import { collectionKey } from './search';
import { Meta, Warning } from './ui';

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
