import { ASK_AT, markReached } from 'ender-launcher/suggest';

/** Whether an instance's card asks ender if it should open on the ask to suggest its mods: a client at 50 or 100 hours. */
export const asksNow = instance => instance.type === 'client' && ASK_AT.includes(markReached(instance.playedMs ?? 0));

/** Whether a card offers to suggest an instance's mods at all: any client, when asked or not. */
export const offersSuggesting = instance => instance.type === 'client';

/** The mods a card offers to suggest, from what ender suggest --json answers: none with fewer than two. */
export const offered = ({ mods } = {}) => (mods?.length >= 2 ? mods : []);

/** The mods a card shows at first, and those a press shows after, in ender's order. */
export const shownFirst = ({ mods, short }) => ({ first: mods.slice(0, short), rest: mods.slice(short) });

/** Whether a pick is enough to send: two or more mods. */
export const enough = picked => picked.size >= 2;
