const STEP = /^:: (.+)$/;

const COUNTED = /^\s+(\S.*?)\s+(\d+)\/(\d+)\s*$/;

/**
 * Where a job is, from ender's lines: its latest step, the count it has printed since (a download's files), and
 * whether that step started the game, after which the lines are the game's own log.
 */
export const jobProgress = (lines = []) => {
	const at = lines.findLastIndex(line => STEP.test(line));
	const step = at === -1 ? undefined : lines[at].match(STEP)[1];
	const counted = lines
		.slice(at + 1)
		.map(line => line.match(COUNTED))
		.findLast(Boolean);

	return {
		step,
		playing: step?.startsWith('Launching ') ?? false,
		counted:
			counted && !step?.startsWith('Launching ')
				? { label: counted[1], done: Number(counted[2]), total: Number(counted[3]) }
				: undefined,
	};
};
