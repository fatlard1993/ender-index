/**
 * The mods ender players suggested a mod goes well with, from the pairs the suggestions workflow shows: each other mod,
 * as a listing entry spells it, with how many players and the most hours behind it, the most suggested first.
 */
export const runWith = (suggestions, key) =>
	(suggestions?.shown ?? [])
		.filter(pair => pair.mods.includes(key))
		.map(({ mods, players, hours }) => {
			const other = mods.find(each => each !== key);
			const split = other.indexOf(':');

			return { other: { host: other.slice(0, split), repo: other.slice(split + 1) }, players, hours };
		})
		.toSorted((a, b) => b.players - a.players);

/** Whether a mod's page has a Related tab: for any relation the listing gives it, or a mod ender players run it with. */
export const showsRelated = (groups, together) => groups.length > 0 || together > 0;
