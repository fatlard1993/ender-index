import { theme } from '@vanilla-bean/components';

import { local } from './local';
import { Command, Meta, Stack } from './ui';

/** A mod a finding blames, as a player reads it: where ender has it from, its build, and the build that worked. */
export const blamedLine = mod =>
	`${mod.spec ?? mod.key ?? mod.modId}${mod.version ? ` ${mod.version}` : ''}${mod.was === undefined ? '' : `, was ${mod.was} when it last worked`}`;

/** What the newest finding of ender crash says on the card: the sentence, the mods, each command to copy. */
export const findingParts = finding => [
	new Meta({ tag: 'p', textContent: finding.said }),
	...finding.mods.map(mod => new Meta({ textContent: blamedLine(mod) })),
	...finding.fix.map(code => new Command({ code, copyButton: true })),
];

/**
 * Why an instance's game crashed, beside its card once a launch job ends that way: read once per job, and naming
 * what changed since it last worked when ender knows of no message it left.
 */
export const crashPanel = name => {
	const panel = new Stack({ style: { gap: theme.space.xs } });
	let readFor;

	/** Shows, for `job`, why the game crashed when `crashed` says a launch of it did, or nothing. */
	const show = (job, crashed) => {
		if (!crashed) {
			readFor = undefined;
			panel.content([]);

			return;
		}

		if (readFor === job.id) return;

		readFor = job.id;
		local
			.crash(name)
			.then(({ findings = [], changes }) => {
				const changed = changes ? changes.changed.length + changes.added.length + changes.removed.length : 0;

				panel.content([
					...(findings[0] ? findingParts(findings[0]) : []),
					...(findings[0] || changed === 0
						? []
						: [new Meta({ tag: 'p', textContent: `${changed} of its mods changed since it last worked` })]),
					new Command({ code: `ender crash ${name}`, copyButton: true }),
				]);
			})
			.catch(error => panel.content(new Meta({ textContent: `Why it crashed did not load: ${error.message}` })));
	};

	return { panel, show };
};
