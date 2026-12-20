import { Select } from '@vanilla-bean/components';

const WORLD = 'world:';
const SERVER = 'server:';

/** What a launch asks ender to open, from the choice the card keeps: a world by its folder, a server by its address. */
export const intoOf = choice => {
	if (choice.startsWith(WORLD)) return { world: choice.slice(WORLD.length) };
	if (choice.startsWith(SERVER)) return { server: choice.slice(SERVER.length) };

	return {};
};

/** The places an instance launches into, as a Select offers them, the first what it opens unless told. */
export const intoOptions = ({ worlds = [], servers = [], joins = null }) => [
	{ label: joins ? `joins ${joins}, as it is set to` : 'opens at the title screen', value: '' },
	...worlds.map(world => ({ label: `opens ${world.name}`, value: `${WORLD}${world.folder}` })),
	...servers.map(server => ({ label: `joins ${server.name || server.address}`, value: `${SERVER}${server.address}` })),
];

/**
 * Beside Launch: where the game goes once it is up, one of the instance's worlds or the servers it lists, kept in
 * `open.into` across the card being drawn again. Nothing when it has neither.
 */
export const launchInto = (instance, open) => {
	const options = intoOptions(instance);

	if (options.length === 1) return [];
	if (!options.some(option => option.value === open.into)) open.into = '';

	return [
		new Select({
			title: `Where ${instance.name} goes once the game is up`,
			options,
			value: open.into,
			onChange: ({ target: { value } }) => {
				open.into = value;
			},
		}),
	];
};
