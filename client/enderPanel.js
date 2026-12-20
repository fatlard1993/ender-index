import { Button, Card, Component, Link, Notify, SectionLabel, theme } from '@vanilla-bean/components';

import { jobProgress } from './jobProgress';
import { isNewer, local, updateReady } from './local';
import { Command, Meta, Row, Stack } from './ui';

/** What the panel says of an upgrade it started, at each stage local.upgradeEnder names, and the count to fill its bar. */
export const upgradeStage = (latest, { job, restarting, waiting }) => {
	if (restarting) return { text: `Downloaded; restarting as ender ${latest}` };
	if (waiting) return { text: `Waiting for ender ${latest} to answer; the page reloads when it does` };

	const { step, counted } = jobProgress(job?.lines ?? []);

	if (!step) return { text: `Asking GitHub for ender ${latest}` };

	return {
		text: counted ? `${step}: ${counted.done} of ${counted.total} ${counted.label}` : step,
		counted,
	};
};

const updateButton = upgrade => {
	const status = new Meta();
	const bar = new Component({ tag: 'progress', style: { display: 'none', width: '100%' } });
	const show = stage => {
		const { text, counted } = upgradeStage(upgrade.latest, stage);

		status.elem.textContent = text;
		bar.elem.style.display = '';

		if (counted) {
			bar.elem.max = counted.total;
			bar.elem.value = counted.done;
		} else bar.elem.removeAttribute('value');
	};
	const button = new Button({
		icon: 'download',
		textContent: `Update to ${upgrade.latest}`,
		onPointerPress: async () => {
			button.options.disabled = true;
			show({});

			try {
				await local.upgradeEnder(show);
			} catch (error) {
				new Notify({ intent: 'danger', content: `ender was not updated: ${error.message}` });
				status.elem.textContent = '';
				bar.elem.style.display = 'none';
				button.options.disabled = false;
			}
		},
	});

	return [button, status, bar];
};

const howTo = {
	self: updateButton,
	brew: () => [
		new Meta({ textContent: 'Homebrew keeps it:' }),
		new Command({ code: 'brew upgrade ender', copyButton: true }),
	],
	checkout: upgrade =>
		upgrade.checkout?.changed
			? []
			: [new Meta({ textContent: "It runs from a checkout: git pull in ender's folder brings it up to date" })],
};

/**
 * For an ender run from a checkout whose folder has changed since it started, as a pull or a commit changes it: what
 * the folder holds now, and a button restarting ender web as that.
 */
export const restartOffer = upgrade => {
	const folder = upgrade?.checkout;

	if (!folder?.changed) return [];

	const status = new Meta();
	const button = new Button({
		icon: 'rotate-right',
		textContent: 'Restart ender web',
		onPointerPress: async () => {
			button.options.disabled = true;
			status.elem.textContent = 'Restarting; the page reloads once ender answers again';

			try {
				await local.restartEnder();
			} catch (error) {
				new Notify({ intent: 'danger', content: `ender web did not restart: ${error.message}` });
				status.elem.textContent = '';
				button.options.disabled = false;
			}
		},
	});

	return [
		new Row({
			style: { flexWrap: 'wrap' },
			append: [
				new Meta({
					textContent:
						folder.version && folder.version !== upgrade.current
							? `ender's folder now holds ${folder.version}; restart to run it.`
							: "ender's folder has changed since it started; restart to run what it holds now.",
				}),
				button,
				status,
			],
		}),
	];
};

const RELEASES = 'https://github.com/fatlard1993/ender-launcher/releases';

export const versionLine = upgrade => {
	if (!upgrade) return [];

	if (upgrade.error || !upgrade.latest) {
		return [
			new Meta({
				tag: 'p',
				textContent: `ender ${upgrade.current ?? ''}; could not ask GitHub for a newer one: ${upgrade.error}`,
			}),
		];
	}

	if (!updateReady(upgrade))
		return [
			new Meta({
				tag: 'p',
				textContent: isNewer(upgrade.current, upgrade.latest)
					? `ender ${upgrade.current}, newer than the newest release, ${upgrade.latest}`
					: `ender ${upgrade.current}, the newest release`,
			}),
		];

	return [
		new Row({
			style: { flexWrap: 'wrap' },
			append: [
				new Meta({ textContent: `ender ${upgrade.latest} is out; this is ${upgrade.current}.` }),
				...(howTo[upgrade.how]?.(upgrade) ?? (upgrade.keptBy ? [new Meta({ textContent: `${upgrade.keptBy}.` })] : [])),
			],
		}),
	];
};

const placeRow = (label, path) =>
	new Row({
		style: { flexWrap: 'wrap' },
		append: [new Meta({ textContent: label }), new Command({ code: path })],
	});

const terminalLabel = () => new Meta({ textContent: 'Terminal' });

const saying = text => new Row({ append: [terminalLabel(), new Meta({ textContent: text })] });

/**
 * Whether /usr/local/bin/ender is Ender.app's ender: once it is, why it cannot be linked from where Ender runs, what
 * other ender is there, or the button and the line to paste that link it.
 */
export const terminalRow = terminal => {
	if (!terminal) return [];
	if (terminal.linked) return [saying('ender works in Terminal')];
	if (terminal.refused) return [saying(terminal.refused)];
	if (terminal.occupied) return [saying(`Terminal's ender is ${terminal.occupied}; Ender leaves it in place`)];

	const status = new Meta();
	const button = new Button({
		icon: 'terminal',
		variant: 'flat',
		textContent: 'Add ender to Terminal',
		onPointerPress: async () => {
			button.options.disabled = true;
			status.elem.textContent = "Waiting for your password in macOS's dialog";

			try {
				await local.linkTerminal();

				if (!local.ender?.terminal?.linked)
					throw new Error('macOS answered, but /usr/local/bin/ender is still not this one');
			} catch (error) {
				new Notify({ intent: 'danger', content: `ender was not added to Terminal: ${error.message}` });
				button.options.disabled = false;
				status.elem.textContent = '';
			}
		},
	});

	return [
		new Row({
			style: { flexWrap: 'wrap' },
			append: [terminalLabel(), new Meta({ textContent: 'ender is not a command there yet' }), button, status],
		}),
		new Row({
			style: { flexWrap: 'wrap' },
			append: [new Meta({ textContent: 'or paste' }), new Command({ code: terminal.line, copyButton: true })],
		}),
	];
};

/** Which ender serves this page, a way to the newest when there is one, and where it lives on this machine. */
export const enderPanel = signal => {
	const body = new Stack({ style: { gap: theme.space.sm } });
	let drawn;
	const draw = () => {
		const { upgrade, ender } = local;
		const shape = JSON.stringify([upgrade, ender]);

		if (shape === drawn) return;

		drawn = shape;
		body.content([
			...versionLine(upgrade),
			...restartOffer(upgrade),
			...(ender?.installed ? [placeRow('Installed at', ender.installed)] : []),
			...terminalRow(ender?.terminal),
			...(ender?.data ? [placeRow('Keeps instances, worlds and downloads in', ender.data)] : []),
			new Row({
				append: [
					new Button({
						icon: 'rotate',
						variant: 'flat',
						textContent: 'Check for updates',
						title: 'Ask GitHub for the newest release now',
						onPointerPress: () => local.loadUpgrade({ again: true }),
					}),
					new Link({ href: RELEASES, target: '_blank', textContent: 'What each release changed' }),
				],
			}),
		]);
	};

	draw();
	local.subscribe(draw, signal);
	local.loadUpgrade();

	return new Card(
		{},
		new Stack({ style: { gap: theme.space.md }, append: [new SectionLabel({ level: 2, textContent: 'ender' }), body] }),
	);
};
