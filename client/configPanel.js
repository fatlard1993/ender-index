import { Card, Dialog, EmptyState, SectionLabel, theme } from '@vanilla-bean/components';

import { local } from './local';
import { checkboxSetting, secretSetting, selectSetting, textSetting } from './settingFields';
import { Meta, Row, Stack } from './ui';

/** The sandbox's settings as the page offers them, auto first, as it is when nothing is set. */
export const SANDBOX_OPTIONS = [
	{ label: 'Sandboxed where this machine can make one', value: 'auto' },
	{ label: 'Always sandboxed, or not launched', value: 'on' },
	{ label: 'Not sandboxed', value: 'off' },
];

/** Turning the sandbox off is asked first: every mod could then read and change the rest of the home folder. */
export const confirmSandbox = (setting, whose) =>
	setting !== 'off'
		? Promise.resolve(true)
		: Dialog.confirm({
				header: `Turn the sandbox off for ${whose}?`,
				body: "Any mod could then read and change everything in your home folder: browser profiles, SSH keys, other launchers' accounts.",
				confirmLabel: 'Turn it off',
				intent: 'danger',
			});

const group = (title, ...rows) =>
	new Stack({
		style: { gap: theme.space.sm },
		append: [new SectionLabel({ level: 3, textContent: title }), ...rows],
	});

/** Fields side by side, sharing the row and wrapping where it is narrow. */
const pair = (...fields) => {
	for (const field of fields) field.elem.style.flex = '1 1 14rem';

	return new Row({ style: { flexWrap: 'wrap', alignItems: 'flex-end' }, append: fields });
};

/** ender's own settings, the ones ender config holds, each saved as it changes. */
const settingsFor = config => {
	const save = key => value => local.changeConfig(key, value);

	return [
		group(
			'Updates',
			checkboxSetting({
				label: 'Update ender to the newest release before each launch',
				checked: config.upgradeOnLaunch,
				save: save('upgradeOnLaunch'),
			}),
			checkboxSetting({
				label: 'Show what a mod update would change, and ask, before installing it',
				checked: config.reviewUpdates,
				save: save('reviewUpdates'),
			}),
			checkboxSetting({
				label: "Take a mod's prerelease build when it is the newest",
				checked: config.prerelease,
				save: save('prerelease'),
			}),
		),
		group(
			'Playing',
			pair(
				textSetting({
					label: 'Memory at start, MB',
					type: 'number',
					value: config.memory?.min,
					placeholder: '512',
					save: save('memory.min'),
				}),
				textSetting({
					label: 'Memory at most, MB',
					type: 'number',
					value: config.memory?.max,
					placeholder: '4096',
					save: save('memory.max'),
				}),
			),
			textSetting({
				label: 'Java',
				value: config.javaPath,
				placeholder: 'The one each Minecraft version needs, found or installed',
				save: save('javaPath'),
			}),
			checkboxSetting({
				label: 'Install the Java a Minecraft version needs when this machine has none',
				checked: config.manageJava,
				save: save('manageJava'),
			}),
			selectSetting({
				label: 'Sandbox',
				options: SANDBOX_OPTIONS,
				value: config.sandbox ?? 'auto',
				confirm: setting => confirmSandbox(setting, 'every instance without a setting of its own'),
				save: save('sandbox'),
			}),
		),
		group(
			'Sharing',
			checkboxSetting({
				label: 'Tell the index which mod crashed the game, in a public issue as your GitHub account',
				checked: config.shareCrashes,
				save: save('shareCrashes'),
			}),
		),
		group(
			'Sources',
			textSetting({
				label: 'Index',
				value: config.index,
				placeholder: 'The published index',
				save: save('index'),
			}),
			secretSetting({
				label: 'GitHub token',
				held: config.githubToken,
				placeholder: "Raises GitHub's sixty requests an hour",
				save: save('githubToken'),
			}),
			secretSetting({
				label: 'CurseForge key',
				held: config.curseforgeKey,
				placeholder: "Lets ender use CurseForge's official API",
				save: save('curseforgeKey'),
			}),
		),
	];
};

/** What ender does for every instance, as ender config holds it, changed here as it is in a terminal. */
export const configPanel = signal => {
	const body = new Stack({ style: { gap: theme.space.lg } });
	let drawn;
	const draw = () => {
		const { config, configError } = local;
		const shape = JSON.stringify([config, configError]);

		if (shape === drawn) return;

		drawn = shape;

		if (configError) {
			body.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: 'ender could not list its settings',
					message: configError,
					action: { textContent: 'Try again', onPointerPress: () => local.refreshConfig() },
				}),
			);

			return;
		}

		if (config === null) {
			body.content(
				new EmptyState({
					icon: 'circle-up',
					title: 'This ender is too old to change its settings here',
					message: '"ender upgrade" brings it up to date; "ender config" changes them meanwhile.',
				}),
			);

			return;
		}

		if (config === undefined) {
			body.content(new EmptyState({ loading: true, title: 'Asking ender how it is set' }));

			return;
		}

		body.content(settingsFor(config));
	};

	draw();
	local.subscribe(draw, signal);
	local.loadConfig();

	return new Card(
		{},
		new Stack({
			style: { gap: theme.space.md },
			append: [
				new SectionLabel({ level: 2, textContent: 'How ender plays' }),
				new Meta({ tag: 'p', textContent: 'For every instance; one can set its own on its card.' }),
				body,
			],
		}),
	);
};
