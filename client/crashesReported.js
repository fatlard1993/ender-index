/** How many players must report a mod, or two mods together, before its page says so. */
export const SHOWN_FROM = 3;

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

/** How many ender players, as a page says it. */
export const playersCount = count => (count === 1 ? '1 ender player' : `${count} ender players`);
