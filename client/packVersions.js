import { Button, Dialog, EmptyState, theme } from '@vanilla-bean/components';
import { changesLine } from 'ender-launcher/packChanges';

import { local } from './local';
import { Chip, Meta, Row, Stack, date } from './ui';

/** A pack in a gist or a GitHub repository keeps its versions: the gist's revisions, or the commits to its pack file. */
export const keepsVersions = instance => /^(gist|gh|github):/.test(instance.pack?.source ?? '');

/** Whether one Minecraft version is older than another, by its numbers. */
export const olderThan = (version, than) => version.localeCompare(than, 'en', { numeric: true }) < 0;

/** What one version of the pack says beside it: when it was saved and what it plays on. */
export const versionFacts = found =>
	found.unreadable
		? `${date(found.at)} · could not be read`
		: [
				date(found.at),
				`Minecraft ${found.minecraft}`,
				found.version && `pack ${found.version}`,
				found.mods !== undefined && `${found.mods} ${found.mods === 1 ? 'mod' : 'mods'}`,
			]
				.filter(Boolean)
				.join(' · ');

/** Which version an instance plays, as a short line for its card. */
export const playingLine = instance =>
	instance.pack?.revision ? `Pack held at ${instance.pack.revision.slice(0, 7)}` : 'Newest pack version';

/**
 * The versions of the gist pack an instance follows, newest first, each with what it plays on, the one it plays
 * marked, and a way to hold any other until the player is ready to move on, or follow the newest again.
 */
export const packVersions = (instance, runJob) => {
	const panel = new Stack({ style: { display: 'none', gap: theme.space.xs } });
	let open = false;

	const choose = async (found, newest) => {
		if (
			olderThan(found.minecraft, instance.minecraft) &&
			!(await Dialog.confirm({
				header: `Go back to Minecraft ${found.minecraft}?`,
				body: `${instance.name} is on Minecraft ${instance.minecraft}. A world already played there may not open on ${found.minecraft}; Minecraft offers to back it up before it tries.`,
				confirmLabel: `Play Minecraft ${found.minecraft}`,
			}))
		)
			return;

		const revision = found.revision === newest ? 'latest' : found.revision;

		runJob(() => local.holdRevision(instance.name, revision), {
			done:
				revision === 'latest'
					? `${instance.name} follows the newest pack version`
					: `${instance.name} holds the pack as it was on ${date(found.at)}`,
		});
	};

	const show = async () => {
		panel.content(new EmptyState({ loading: true, title: 'Reading the versions of its pack' }));

		try {
			const { held, revisions } = await local.revisions(instance.name);
			const newest = revisions[0]?.revision;
			const playing = held ?? newest;

			panel.content([
				...(held ? [new Meta({ textContent: 'Held at an older version until you move it on.' })] : []),
				...revisions.map(
					found =>
						new Row({
							style: { alignItems: 'center' },
							append: [
								new Stack({
									style: { gap: '0' },
									append: [
										new Meta({ textContent: versionFacts(found) }),
										...(found.changes ? [new Meta({ textContent: changesLine(found.changes) })] : []),
									],
								}),
								...(found.revision === newest ? [new Chip({ textContent: 'newest' })] : []),
								...(found.revision === playing ? [new Chip({ textContent: held ? 'held' : 'playing' })] : []),
								...(found.revision === playing || found.unreadable
									? []
									: [
											new Button({
												variant: 'flat',
												textContent: found.revision === newest ? 'Follow the newest' : 'Play this version',
												onPointerPress: () => choose(found, newest),
											}),
										]),
							],
						}),
				),
			]);
		} catch (error) {
			panel.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: 'The versions of its pack did not load',
					message: error.message,
					action: { textContent: 'Try again', onPointerPress: () => show() },
				}),
			);
		}
	};

	const toggle = new Button({
		icon: 'clock-rotate-left',
		variant: 'flat',
		textContent: 'Pack versions',
		title: `${playingLine(instance)}; choose another version of the pack`,
		onPointerPress: () => {
			open = !open;
			panel.elem.style.display = open ? '' : 'none';
			if (open) show();
		},
	});

	return { toggle, panel };
};
