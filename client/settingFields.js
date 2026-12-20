import { Button, Input, Label, Notify, Select, theme } from '@vanilla-bean/components';

import { Meta, Row } from './ui';

const told = (intent, content, options) => new Notify({ intent, content, ...options });

/** A checkbox and what it does, on a line of its own; what ender refused is said, and the box put back. */
export const checkboxSetting = ({ label, checked, save }) => {
	const input = new Input({
		type: 'checkbox',
		value: checked,
		onChange: async ({ target }) => {
			try {
				await save(target.checked);
			} catch (error) {
				target.checked = !target.checked;
				told('danger', `${label}: ${error.message}`, { anchor: input });
			}
		},
	});

	return new Label(
		{
			label,
			variant: 'inline-after',
			style: { width: 'auto', margin: 0, padding: 0, backgroundColor: 'transparent' },
		},
		input,
	);
};

/** What a field holds as the setting takes it: nothing typed is unset. */
const valueOf = (text, type) => {
	if (text === '') return null;

	return type === 'number' ? Number(text) : text;
};

/**
 * A field saved once the change is made, as Enter or leaving it makes it: emptied, the setting is unset, and what
 * ender refused is shown on the field until what it holds changes.
 */
export const textSetting = ({ label, value, placeholder = '', type = 'text', save }) => {
	let refused;
	const input = new Input({
		type,
		value: value ?? '',
		placeholder,
		attributes: { 'aria-label': label },
		validate: typed => (refused && String(typed ?? '') === refused.text ? refused.message : undefined),
		onChange: async ({ target }) => {
			const text = target.value.trim();

			refused = undefined;

			try {
				await save(valueOf(text, type));
				// The panel is drawn again from what ender then holds, so this is said where it does not move
				told('success', `${label}: ${text === '' ? 'unset' : 'saved'}`);
			} catch (error) {
				refused = { text: target.value, message: error.message };
			}

			input.validate();
		},
	});

	return new Label({ label, style: { margin: 0 } }, input);
};

/** One of a few values, saved as it is chosen; `confirm` may ask first, and a refusal puts the choice back. */
export const selectSetting = ({ label, options, value, save, confirm = async () => true }) => {
	const select = new Select({
		title: label,
		options,
		value,
		onChange: async ({ target }) => {
			const chosen = target.value;

			try {
				if (!(await confirm(chosen))) throw Object.assign(new Error('kept as it was'), { quiet: true });

				await save(chosen);
				value = chosen;
			} catch (error) {
				target.value = value;
				if (!error.quiet) told('danger', `${label}: ${error.message}`, { anchor: select });
			}
		},
	});

	return new Label({ label, style: { margin: 0 } }, select);
};

/**
 * A key ender keeps, which the page never sees: whether one is set and where, and forgetting it; or a field to give
 * one, sent once and then cleared.
 */
export const secretSetting = ({ label, held, placeholder, save }) => {
	if (held?.set) {
		return new Row({
			style: { flexWrap: 'wrap', alignItems: 'center' },
			append: [
				new Meta({ textContent: `${label}: set${held.keptIn ? `, kept in ${held.keptIn}` : ''}` }),
				new Button({
					icon: 'xmark',
					variant: 'flat',
					textContent: 'Forget it',
					onPointerPress: async () => {
						try {
							await save(null);
						} catch (error) {
							told('danger', `${label} was not forgotten: ${error.message}`);
						}
					},
				}),
			],
		});
	}

	const input = new Input({ type: 'password', placeholder, attributes: { 'aria-label': label } });
	const keep = async () => {
		const given = String(input.options.value ?? '').trim();

		if (given === '') return;

		try {
			await save(given);
		} catch (error) {
			told('danger', `${label} was not kept: ${error.message}`, { anchor: input });
		}
	};

	input.elem.addEventListener('keydown', event => {
		if (event.key === 'Enter') keep();
	});

	return new Row({
		style: { flexWrap: 'wrap', alignItems: 'flex-end', gap: theme.space.sm },
		append: [
			new Label({ label, style: { flex: '1 1 14rem', margin: 0 } }, input),
			new Button({ icon: 'key', textContent: 'Keep it', onPointerPress: keep }),
		],
	});
};
