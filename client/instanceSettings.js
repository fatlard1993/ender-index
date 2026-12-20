import { Button, Dialog, EmptyState, theme } from '@vanilla-bean/components';

import { SANDBOX_OPTIONS, confirmSandbox } from './configPanel';
import { loadVersions } from './data';
import { local } from './local';
import { olderThan } from './packVersions';
import { LOADERS } from './search';
import { selectSetting, textSetting } from './settingFields';
import { Row, Stack } from './ui';

const INSTANCE_LOADERS = { ...LOADERS, vanilla: 'Vanilla' };

/** Fields side by side, sharing the row and wrapping where it is narrow. */
const pair = (...fields) => {
	for (const field of fields) field.elem.style.flex = '1 1 14rem';

	return new Row({ style: { flexWrap: 'wrap', alignItems: 'flex-end' }, append: fields });
};

/** A setting an instance may leave to ender's, named with what ender's is. */
const following = (label, setting) => [{ label: `As ender's settings say (${label})`, value: '' }, ...setting];

const SWITCH = [
	{ label: 'On', value: 'true' },
	{ label: 'Off', value: 'false' },
];

const moveConfirmed = (instance, version) =>
	Dialog.confirm({
		header: `Move ${instance.name} to Minecraft ${version}?`,
		body: olderThan(version, instance.minecraft)
			? `Every mod moves with it, and a world already played on ${instance.minecraft} may not open on ${version}; Minecraft offers to back it up before it tries.`
			: 'Every mod moves with it. One with no build for that version stops the move, and says which.',
		confirmLabel: `Move to ${version}`,
	});

const loaderConfirmed = (instance, loader) =>
	Dialog.confirm({
		header: `Play ${instance.name} on ${INSTANCE_LOADERS[loader] ?? loader}?`,
		body: 'Mods made for another loader will not load on it.',
		confirmLabel: 'Change the loader',
	});

/**
 * Everything ender set holds for one instance, each saved as it changes; what it leaves to ender's settings says what
 * those are. Moving the game version is a job the card follows.
 */
export const instanceSettings = (instance, runJob) => {
	const panel = new Stack({ style: { display: 'none', gap: theme.space.sm } });
	let open = false;

	const fields = (settings, config, versions) => {
		const save = key => async value => {
			draw(await local.changeInstanceSetting(instance.name, key, value), config, versions);
		};
		const client = instance.type === 'client';
		const memory = config?.memory ?? { min: 512, max: 4096 };

		return [
			pair(
				selectSetting({
					label: 'Minecraft',
					options: (versions.includes(instance.minecraft) ? versions : [instance.minecraft, ...versions]).map(
						version => ({ label: version, value: version }),
					),
					value: instance.minecraft,
					confirm: version => moveConfirmed(instance, version),
					save: version =>
						runJob(() => local.moveMinecraft(instance.name, version), {
							done: `${instance.name} plays Minecraft ${version}`,
						}),
				}),
				selectSetting({
					label: 'Loader',
					options: Object.entries(INSTANCE_LOADERS).map(([value, label]) => ({ label, value })),
					value: settings.loader ?? 'vanilla',
					confirm: loader => loaderConfirmed(instance, loader),
					save: async loader => {
						await save('loader')(loader);
						await local.reload();
					},
				}),
				textSetting({
					label: 'Loader version',
					value: settings.loaderVersion,
					placeholder: 'The newest for its Minecraft',
					save: save('loaderVersion'),
				}),
			),
			pair(
				textSetting({
					label: 'Memory at start, MB',
					type: 'number',
					value: settings['memory.min'],
					placeholder: `ender's: ${memory.min}`,
					save: save('memory.min'),
				}),
				textSetting({
					label: 'Memory at most, MB',
					type: 'number',
					value: settings['memory.max'],
					placeholder: `ender's: ${memory.max}`,
					save: save('memory.max'),
				}),
			),
			textSetting({
				label: 'Java',
				value: settings.javaPath,
				placeholder: config?.javaPath ? `ender's: ${config.javaPath}` : 'The one its Minecraft needs',
				save: save('javaPath'),
			}),
			...(client
				? [
						textSetting({
							label: 'Joins on launch',
							value: settings.server,
							placeholder: 'No server: the title screen',
							save: save('server'),
						}),
						pair(
							textSetting({
								label: 'Window width',
								type: 'number',
								value: settings['window.width'],
								placeholder: "The game's own",
								save: save('window.width'),
							}),
							textSetting({
								label: 'Window height',
								type: 'number',
								value: settings['window.height'],
								placeholder: "The game's own",
								save: save('window.height'),
							}),
						),
						selectSetting({
							label: 'Sandbox',
							options: following(
								SANDBOX_OPTIONS.find(option => option.value === (config?.sandbox ?? 'auto'))?.label.toLowerCase(),
								SANDBOX_OPTIONS,
							),
							value: settings.sandbox ?? '',
							confirm: setting => confirmSandbox(setting, instance.name),
							save: setting => save('sandbox')(setting || null),
						}),
					]
				: []),
			selectSetting({
				label: 'Show what a mod update would change, and ask, before installing it',
				options: following(config?.reviewUpdates ? 'on' : 'off', SWITCH),
				value: settings.reviewUpdates === null ? '' : String(settings.reviewUpdates),
				save: choice => save('reviewUpdates')(choice === '' ? null : choice === 'true'),
			}),
			textSetting({
				label: 'Game folder',
				value: settings.gameDir,
				placeholder: settings.gameDir,
				save: save('gameDir'),
			}),
		];
	};

	const draw = (settings, config, versions) => panel.content(fields(settings, config, versions));

	const show = async () => {
		panel.content(new EmptyState({ loading: true, title: 'Reading its settings' }));

		try {
			const [settings, versions] = await Promise.all([
				local.instanceSettings(instance.name),
				loadVersions().catch(() => []),
				local.loadConfig(),
			]);

			draw(settings, local.config, versions);
		} catch (error) {
			panel.content(
				new EmptyState({
					icon: error.status === 404 ? 'circle-up' : 'triangle-exclamation',
					title: error.status === 404 ? 'This ender is too old to change these here' : 'Its settings did not load',
					message:
						error.status === 404
							? '"ender upgrade" brings it up to date; "ender set" changes them meanwhile.'
							: error.message,
					...(error.status === 404 ? {} : { action: { textContent: 'Try again', onPointerPress: () => show() } }),
				}),
			);
		}
	};

	const toggle = new Button({
		icon: 'sliders',
		variant: 'flat',
		textContent: 'Settings',
		title: `How ${instance.name} plays: its versions, memory, Java, window and sandbox`,
		onPointerPress: () => {
			open = !open;
			panel.elem.style.display = open ? '' : 'none';
			if (open) show();
		},
	});

	return { toggle, panel };
};
