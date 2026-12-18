import {
	Button,
	Card,
	Content,
	EmptyState,
	Input,
	Link,
	Notify,
	SectionLabel,
	View,
	theme,
} from '@vanilla-bean/components';

import { loadInterest, loadListing } from './data';
import { local } from './local';
import { yourMods } from './mine';
import { modPath, pictureUrl, titleOf } from './search';
import { Meta, Row, Stack, Title, Warning, authorsPath, avatar, count, date, siteBar, siteFooter } from './ui';
import { hrefOf } from './route';
import { pageTitle } from './pageTitle';

/** What each lack costs a mod, said to its author, with the part of the guide that says how to mend it. */
const LACKS = {
	funding:
		'Players have no way to pay you for it: no FUNDING.yml here or on your account, no support link in its metadata, and no donation link on its Modrinth project or your others there.',
	releases: 'It has no release with a jar, so players have ender build it from source, which takes them minutes.',
};

const ASKED = { funding: 'would pay you', releases: 'asked for a built release' };

const needLine = ({ need, asked }) =>
	new Warning({
		append: [
			`${LACKS[need]} `,
			...(asked > 0 ? [`${count(asked)} ${asked === 1 ? 'player' : 'players'} ${ASKED[need]}. `] : []),
			new Link({ href: authorsPath(need), textContent: 'How to fix that' }),
		],
	});

const modCard = ({ entry, needs }) =>
	new Card(
		{},
		new Row({
			style: { flexWrap: 'nowrap', alignItems: 'flex-start', gap: theme.space.md },
			append: [
				avatar(pictureUrl(entry, 96), 48),
				new Stack({
					style: { flex: '1', minWidth: '0', overflowWrap: 'anywhere', gap: theme.space.sm },
					append: [
						new Row({
							append: [
								new Link({ href: hrefOf(modPath(entry)), append: new Title({ textContent: titleOf(entry) }) }),
								new Meta({
									textContent: [
										entry.repo,
										`${count(entry.stars ?? 0)} stars`,
										entry.downloads === undefined ? '' : `${count(entry.downloads)} downloads`,
										entry.latest?.published ? `released ${date(entry.latest.published)}` : '',
									]
										.filter(Boolean)
										.join(' · '),
								}),
							],
						}),
						...(needs.length > 0
							? needs.map(needLine)
							: [new Meta({ textContent: 'Releases with jars, and a way for players to pay you: nothing to do.' })]),
					],
				}),
			],
		}),
	);

/** Ask the index to list a mod of the player's now, as the account ender signs in with; the issue says how it went. */
const listMod = () => {
	const result = new Meta({ tag: 'span' });
	const field = new Input({
		placeholder: 'gh:you/your-mod, or its link',
		attributes: { 'aria-label': 'Your mod' },
		style: { flex: '1', minWidth: '14em', width: 'auto' },
	});
	const button = new Button({
		icon: 'list',
		textContent: 'List it now',
		onPointerPress: async () => {
			button.options.disabled = true;

			try {
				const { url, before } = await local.listMod(field.options.value);

				result.content([
					before ? 'Asked before: ' : 'Asked: it is crawled within a few minutes, and ',
					new Link({ href: url, target: '_blank', textContent: before ? 'the issue' : 'the issue says how it went' }),
				]);
			} catch (error) {
				new Notify({ intent: 'danger', content: `The index was not asked to list it: ${error.message}` });
			} finally {
				button.options.disabled = false;
			}
		},
	});

	return new Stack({
		style: { marginTop: theme.space.lg },
		append: [
			new SectionLabel({ level: 2, textContent: 'A mod of yours missing?' }),
			new Meta({
				tag: 'p',
				textContent:
					'The index finds mods by their metadata and topics, which can take a few nights. Name one here and it is listed within minutes, once its newest release has a mod jar.',
			}),
			new Row({ append: [field, button] }),
			result,
		],
	});
};

/**
 * The mods of the GitHub account ender signs in as, each with what the index cannot do for it and how many players
 * asked: only ender, signed in, knows whose page this is.
 */
export default class MinePage extends View {
	build() {
		const body = new Stack({ append: new EmptyState({ loading: true, title: 'Asking ender who you are on GitHub' }) });

		document.title = pageTitle('Your mods');
		this.content([
			siteBar(undefined, { label: 'Your mods' }),
			new Content({ column: 900, style: { paddingBlock: theme.space.md }, append: [body, siteFooter()] }),
		]);

		this.show(body).catch(error =>
			body.content(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: 'Your mods did not load',
					message: error.message,
					action: { textContent: 'Try again', onPointerPress: () => this.render() },
				}),
			),
		);
	}

	async show(body) {
		if (!(await local.ready())) {
			body.content(
				new EmptyState({
					icon: 'user',
					title: 'Only ender knows whose mods these are',
					message: 'Run ender web, signed in to GitHub, and open this page from it: it lists the mods of that account.',
				}),
			);

			return;
		}

		await local.loadAccount();

		if (!local.login) {
			body.content(
				new EmptyState({
					icon: 'user',
					title: 'ender is not signed in to GitHub',
					message:
						local.accountError ??
						'This ender is too old to say who it signs in as: ender upgrade brings it up to date.',
				}),
			);

			return;
		}

		const [entries, { interest }] = await Promise.all([loadListing(), loadInterest()]);
		const mods = yourMods({ entries, login: local.login, organizations: local.organizations, interest });
		const lacking = mods.filter(({ needs }) => needs.length > 0).length;

		if (this.signal.aborted) return;

		body.content([
			mods.length > 0
				? new Meta({
						tag: 'p',
						textContent: `Signed in to GitHub as ${local.login}: ${count(mods.length)} of your repositories${local.organizations.length > 0 ? ` and your organizations'` : ''} are in the index, ${lacking > 0 ? `${count(lacking)} of them with something the index cannot do for players` : 'and each has what players need'}.`,
					})
				: new EmptyState({
						icon: 'cube',
						title: 'No mods of yours in the index yet',
						message: `Signed in to GitHub as ${local.login}. Mods of the organizations you belong to are listed here too, when your sign-in may read them (gh auth refresh -s read:org); name one of yours below to list it now.`,
					}),
			new Link({ href: authorsPath(), textContent: 'What the index reads from your repositories' }),
			...mods.map(modCard),
			listMod(),
		]);
	}
}
