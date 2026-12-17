import { Link, SectionLabel, theme } from '@vanilla-bean/components';

import { loadSuggestions } from './data';
import { runWith } from './runWith';
import { hrefOf } from './route';
import { collectionKey, modPath } from './search';
import { Meta, Row, Stack } from './ui';

/**
 * The mods ender players run a mod with, by their suggestions, kept apart from what its author or theirs declares:
 * empty until the counts load, and when there are none. `found` answers how many there are, none when they did not load.
 */
export const playedTogether = entry => {
	const panel = new Stack({ style: { gap: theme.space.xs } });

	const found = loadSuggestions()
		.then(suggestions => runWith(suggestions, collectionKey(entry)))
		.catch(() => []);

	found.then(pairs => {
		if (pairs.length === 0) return;

		panel.content([
			new SectionLabel({ textContent: 'Ender players run it with' }),
			new Meta({
				tag: 'p',
				textContent:
					"Suggested by players who play them together, not declared by either mod's author. A pair stops showing once one is.",
			}),
			...pairs.map(
				({ other, players, hours }) =>
					new Row({
						style: { alignItems: 'center' },
						append: [
							new Link({ href: hrefOf(modPath(other)), textContent: other.repo }),
							new Meta({ textContent: `${players} players, up to ${hours} hours together` }),
						],
					}),
			),
		]);
	});

	return { panel, found: found.then(pairs => pairs.length) };
};
