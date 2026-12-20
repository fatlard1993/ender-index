import { Button, Input, Label, Link, theme } from '@vanilla-bean/components';
import { askToSuggest } from 'ender-launcher/suggest';

import { local } from './local';
import { enough, offered, shownFirst } from './suggestOffer';
import { Meta, Row, Stack } from './ui';

/**
 * The ask to suggest which of an instance's mods really complement each other, on the card of one at a mark ender asks
 * at (asksNow) until the player picks or says not now: a box for each mod ender lists, the first few shown and the rest
 * a press away. Sends the ones ticked, as the player's GitHub account.
 */
export const suggestingPanel = instance => {
	const panel = new Stack({ style: { gap: theme.space.xs } });
	const picked = new Set();

	const box = (key, send) =>
		new Label(
			{
				label: key,
				variant: 'inline-after',
				style: { width: 'auto', margin: 0, padding: 0, backgroundColor: 'transparent' },
			},
			new Input({
				type: 'checkbox',
				value: false,
				onChange: ({ target: { checked } }) => {
					if (checked) picked.add(key);
					else picked.delete(key);

					send.options.disabled = !enough(picked);
				},
			}),
		);

	const show = answer => {
		const mods = offered(answer);

		if (mods.length === 0) {
			panel.content([]);

			return;
		}

		const said = new Meta({});
		const send = new Button({
			variant: 'flat',
			textContent: 'Suggest these',
			disabled: true,
			title: 'Tells the index, as your GitHub account, in a public issue: only the mods ticked, and the hours played',
			onPointerPress: async () => {
				send.options.disabled = true;
				said.elem.textContent = 'Suggesting...';

				try {
					const { filed } = await local.suggest(instance.name, [...picked]);

					said.content([
						filed.before ? 'You suggested these together before: ' : 'Suggested, in a public issue: ',
						new Link({ href: filed.url, target: '_blank', textContent: `#${filed.number}` }),
					]);
				} catch (error) {
					said.elem.textContent = `Not suggested: ${error.message}`;
					send.options.disabled = !enough(picked);
				}
			},
		});
		const notNow = new Button({
			variant: 'flat',
			textContent: 'Not now',
			title: 'ender asks again at the next mark, and ender suggest picks them at any time',
			onPointerPress: async () => {
				notNow.options.disabled = true;

				try {
					await local.notNow(instance.name);
					panel.content([]);
				} catch (error) {
					said.elem.textContent = `Not saved: ${error.message}`;
					notNow.options.disabled = false;
				}
			},
		});
		const { first, rest } = shownFirst({ mods, short: answer.short });
		const boxes = new Stack({ style: { gap: theme.space.xs }, append: first.map(key => box(key, send)) });
		const more =
			rest.length > 0
				? new Button({
						variant: 'flat',
						textContent: `Show ${rest.length} more, which pair with more already`,
						onPointerPress: () => {
							boxes.elem.append(...rest.map(key => box(key, send).elem));
							more.elem.remove();
						},
					})
				: undefined;

		panel.content([
			new Meta({
				tag: 'p',
				textContent: answer.mark
					? askToSuggest(instance.name, answer.mark)
					: 'Which of these mods really complement each other? Suggesting them helps other players find them.',
			}),
			boxes,
			...(more ? [more] : []),
			new Row({ style: { alignItems: 'center' }, append: [send, notNow, said] }),
		]);
	};
	const failed = error =>
		panel.content(new Meta({ textContent: `The mods to suggest did not load: ${error.message}` }));

	local
		.suggestions(instance.name)
		.then(answer => answer.ask && show(answer))
		.catch(failed);

	return panel;
};
