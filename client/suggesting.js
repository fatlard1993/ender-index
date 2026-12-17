import { Button, Input, Label, Link, theme } from '@vanilla-bean/components';
import { askToSuggest } from 'ender-launcher/suggest';

import { local } from './local';
import { enough, offered } from './suggestOffer';
import { Meta, Row, Stack } from './ui';

/**
 * The card's offer to suggest which of an instance's mods really complement each other: the ask, a box for each mod
 * ender lists, and a button that sends the ones ticked, as the player's GitHub account. Empty when there is nothing to offer.
 */
export const suggestingPanel = instance => {
	const panel = new Stack({ style: { gap: theme.space.xs } });
	const picked = new Set();

	local
		.suggestions(instance.name)
		.then(answer => {
			const mods = offered(answer);

			if (mods.length === 0) return;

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

			panel.content([
				new Meta({ tag: 'p', textContent: askToSuggest(instance.name, answer.mark) }),
				...mods.map(
					key =>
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
						),
				),
				new Row({ style: { alignItems: 'center' }, append: [send, said] }),
			]);
		})
		.catch(error => panel.content(new Meta({ textContent: `The mods to suggest did not load: ${error.message}` })));

	return panel;
};
