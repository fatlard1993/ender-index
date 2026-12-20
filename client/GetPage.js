import { Content, Link, SectionLabel, View, theme } from '@vanilla-bean/components';

import { ABOUT_ENDER, BREW, DOWNLOADS, THE_ICON, THE_SCRIPT, installFor, systemOf } from './getEnder';
import { Command, Meta, Row, Stack, siteBar, siteFooter } from './ui';
import { GET_TITLE, pageTitle } from './pageTitle';

export const commandRow = command => new Row({ append: new Command({ code: command, copyButton: true }) });

const downloadButton = file =>
	new Link({ variant: 'button', href: file.href, icon: 'download', textContent: file.label });

export const downloadSection = (system, level = 2) => {
	const download = DOWNLOADS[system];

	return [
		new SectionLabel({ level, textContent: `Download for ${download.label}` }),
		...(download.requires ? [new Meta({ tag: 'p', textContent: `Needs ${download.requires}.` })] : []),
		new Row({ style: { flexWrap: 'wrap' }, append: download.files.map(downloadButton) }),
		new Meta({ tag: 'p', textContent: download.steps }),
	];
};

const paragraph = textContent => new Meta({ tag: 'p', textContent });

export default class GetPage extends View {
	build() {
		const mine = systemOf(navigator.userAgent);
		const install = installFor(mine);
		const otherInstall = installFor(mine === 'windows' ? 'linux' : 'windows');
		const otherDownloads = Object.keys(DOWNLOADS).filter(system => system !== mine);

		document.title = pageTitle(GET_TITLE);

		this.content([
			siteBar(undefined, { label: 'Get ender' }),
			new Content({
				column: 900,
				style: { paddingBlock: theme.space.md },
				append: [
					new Stack({
						style: { gap: theme.space.md },
						append: [
							paragraph(ABOUT_ENDER),
							paragraph(THE_ICON),
							...(DOWNLOADS[mine] ? downloadSection(mine) : []),
							new SectionLabel({
								level: 2,
								textContent: DOWNLOADS[mine] ? 'Or from a terminal' : `On ${install.label}`,
							}),
							commandRow(install.command),
							paragraph(THE_SCRIPT),
							...(mine === 'windows'
								? []
								: [
										new SectionLabel({ level: 2, textContent: 'With Homebrew' }),
										commandRow(BREW),
										new Meta({
											tag: 'p',
											append: ['Then ', new Command({ code: 'ender desktop' }), ' adds the Ender icon.'],
										}),
									]),
							new SectionLabel({ level: 2, textContent: 'Then' }),
							paragraph('Open Ender, or in a terminal:'),
							commandRow('ender new survival'),
							commandRow('ender launch'),
							new Meta({
								tag: 'p',
								append: [
									'makes an instance on the newest release with Fabric, and plays it. Each mod here has the ender add line that puts it in one. The game plays offline until you sign in to Microsoft, in Settings or with ',
									new Command({ code: 'ender account add' }),
									', with nothing to set up first.',
								],
							}),
							new SectionLabel({ level: 2, textContent: 'On other systems' }),
							...otherDownloads.flatMap(system => downloadSection(system, 3)),
							new SectionLabel({ level: 3, textContent: `On ${otherInstall.label}` }),
							commandRow(otherInstall.command),
							new Meta({
								tag: 'p',
								append: [
									'To work on ender itself, run it from ',
									new Link({
										href: 'https://github.com/fatlard1993/ender-launcher#working-on-ender',
										target: '_blank',
										textContent: 'its source',
									}),
									'.',
								],
							}),
						],
					}),
					siteFooter(),
				],
			}),
		]);
	}
}
