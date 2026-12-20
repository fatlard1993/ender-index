import { EmptyState, Link, SectionLabel, styled } from '@vanilla-bean/components';
import { hoursOf } from 'ender-launcher/played';

import { instancePicker } from './controls';
import { loadListing } from './data';
import { instanceList } from './InstancesPage';
import { modrinthNamed } from './instanceMods';
import { modrinthProjects } from './modrinthProjects';
import { local } from './local';
import { ROUTES, hrefOf } from './route';
import { LOADERS } from './search';
import { Meta, Stack } from './ui';

/** Wide enough for the search's 900px column and the panel beside it, each with room to spare. */
export const SIDE_PANEL_MEDIA = '(min-width: 1300px)';

/** Beside the search on a screen wide enough for both, and nowhere else: a narrower one keeps the picker above. */
const Panel = styled.Component(
	({ space, colors }) => `
		display: none;
		flex: none;
		flex-direction: column;
		gap: ${space.sm};
		width: 380px;
		overflow: auto;
		padding: ${space.md};
		border-left: 1px solid ${colors.border};

		@media ${SIDE_PANEL_MEDIA} {
			&.available {
				display: flex;
			}
		}
	`,
);

/** The search's own row of instance controls, which the panel stands in for where it shows. */
export const NarrowOnly = styled.Component(
	() => `
		@media ${SIDE_PANEL_MEDIA} {
			display: none;
		}
	`,
);

/** What an instance is, in a line each: its game and loader, the pack it follows, how long it has been played, where. */
export const instanceFacts = details => {
	const worlds = details.worlds?.length ?? 0;
	const servers = details.servers?.length ?? 0;

	return [
		[
			`Minecraft ${details.minecraft}`,
			[{ ...LOADERS, vanilla: 'Vanilla' }[details.loader?.type] ?? details.loader?.type, details.loader?.version]
				.filter(Boolean)
				.join(' '),
			details.active && 'active',
		]
			.filter(Boolean)
			.join(' · '),
		details.pack &&
			`Follows ${details.pack.source}${details.pack.revision ? `, held at ${details.pack.revision.slice(0, 7)}` : ''}`,
		details.playedMs !== undefined && `${hoursOf(details.playedMs)} hours played`,
		(worlds > 0 || servers > 0) &&
			[
				worlds > 0 && `${worlds} ${worlds === 1 ? 'world' : 'worlds'}`,
				servers > 0 && `${servers} ${servers === 1 ? 'server' : 'servers'}`,
			]
				.filter(Boolean)
				.join(' · '),
	].filter(Boolean);
};

/**
 * The instance the search installs into, beside it on a wide screen: the picker, what the instance is, and everything
 * it installs, as its card on the instances page lists them, drawn again whenever what it has installed changes.
 */
export const instancePanel = signal => {
	const panel = new Panel({ tag: 'aside' });
	const facts = new Stack({ style: { gap: '2px' } });
	const said = new Meta();
	const mods = new Stack();
	const yours = new Link({ href: hrefOf(ROUTES.mine), textContent: 'Your mods', style: { display: 'none' } });
	let picker;
	let drawnFor;
	let asked = 0;

	const runJob = async (starting, done) => {
		said.elem.textContent = '';

		try {
			await local.finished(await starting());
			said.elem.textContent = done;
		} catch (error) {
			said.elem.textContent = `${local.selected}: ${error.message}`;
		}

		load();
	};
	const handlers = {
		onToggle: (key, on) =>
			runJob(() => local.setOptional(local.selected, key, on), `${on ? 'Turned on' : 'Turned off'} ${key}`),
		onDrop: spec => runJob(() => local.dropFrom(local.selected, [spec]), `Removed ${spec}`),
	};

	const load = async () => {
		const name = local.selected;
		const ask = ++asked;
		const current = () => ask === asked && !signal.aborted;

		if (name === undefined) return;

		try {
			const details = await local.details(name);
			const known = { listing: [], published: new Map() };
			const draw = () => {
				if (!current()) return;

				const listed = instanceList(details, known.listing, handlers, known.published);

				facts.content(instanceFacts(details).map(line => new Meta({ tag: 'div', textContent: line })));
				mods.content(
					listed.length > 0
						? listed
						: new EmptyState({
								icon: 'puzzle-piece',
								title: 'No mods chosen yet',
								message: 'Add them from the search',
							}),
				);
			};

			draw();
			loadListing()
				.then(listing => ((known.listing = listing), draw()))
				.catch(() => {});
			modrinthProjects(modrinthNamed(details))
				.then(published => ((known.published = published), draw()))
				.catch(() => {});
		} catch (error) {
			if (!current()) return;

			facts.content([]);
			mods.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: `${name}'s mods did not load`,
					message: error.message,
					action: { textContent: 'Try again', onPointerPress: () => load() },
				}),
			);
		}
	};

	// Drawn again for another instance, once ender says it installed or removed something from a repository, and once a
	// job on the instance ends, which covers what came from Modrinth or CurseForge, whose keys local.installed leaves out
	const follow = () => {
		const job = local.jobFor(local.selected);
		const shown = [
			local.selected,
			job && `${job.id} ${job.state === 'running' ? 'running' : 'ended'}`,
			...[...local.installed].sort(),
		].join('\n');

		picker.options.value = local.selected;
		if (shown !== drawnFor) {
			drawnFor = shown;
			load();
		}
	};

	local.ready().then(available => {
		if (!available || signal.aborted) return;

		// Made once ender web has listed the instances, which the picker offers
		picker = instancePicker();
		panel.content([
			new SectionLabel({ textContent: 'Installing into' }),
			picker,
			facts,
			new Link({ href: hrefOf(ROUTES.instances), textContent: 'Launch and manage it on the instances page' }),
			yours,
			said,
			mods,
		]);
		panel.addClass('available');
		local.subscribe(follow, signal);
		local.watchJobs(follow, signal);
		follow();
		local.loadAccount().then(() => {
			if (local.login && !signal.aborted) yours.elem.style.display = '';
		});
	});

	return panel;
};
