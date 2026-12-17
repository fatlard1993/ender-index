/** The mods a card offers to suggest, from what ender suggest --json answers: none before the first mark, or with fewer than two. */
export const offered = ({ mark, mods } = {}) => (mark && mods?.length >= 2 ? mods : []);

/** Whether a pick is enough to send: two or more mods. */
export const enough = picked => picked.size >= 2;
