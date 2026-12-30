import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { jobProgress } from '../client/jobProgress';
import { browser } from './dom';

let restore;
let maker;
let instances;
let local;

beforeAll(async () => {
	restore = browser();
	maker = await import('../client/packMaker');
	instances = await import('../client/InstancesPage');
	local = await import('../client/local');
});

afterAll(() => restore());

describe('making a pack', () => {
	test('names each mod as search writes it, and nothing it needs', () => {
		expect(
			maker.packOf({
				name: 'Family',
				minecraft: '26.3',
				loader: 'fabric',
				items: [
					{ host: 'github', repo: 'fatlard1993/big-boats' },
					{ host: 'codeberg', repo: 'someone/mod' },
					{ repo: 'CaffeineMC/sodium' },
				],
			}),
		).toEqual({
			format: 1,
			name: 'Family',
			minecraft: '26.3',
			loader: 'fabric',
			mods: ['gh:fatlard1993/big-boats', 'cb:someone/mod', 'gh:CaffeineMC/sodium'],
		});
	});

	test("an instance takes a pack's name as one ender accepts, nothing a path could use", () => {
		expect(maker.instanceNameOf('Family Pack!')).toBe('family-pack');
		expect(maker.instanceNameOf('../../etc')).toBe('etc');
		expect(maker.instanceNameOf('   ')).toBe('pack');
		expect(maker.instanceNameOf('x'.repeat(80))).toHaveLength(64);
	});

	test("puts the dialog's way out first and publishing, its main verb, last", () => {
		const dialog = maker.packDialog([{ host: 'github', repo: 'CaffeineMC/sodium' }]);
		const labels = [...dialog.elem.querySelectorAll('footer button, .footer button')].map(button =>
			button.textContent.trim(),
		);

		expect(labels).not.toContain('Copy');
		expect(labels[0]).toBe('Close');
		expect(labels.at(-1)).toBe('Publish as gist');
		dialog.close();
	});

	test('previews the pack as a Code block that follows its name and copies it with its own button', () => {
		const dialog = maker.packDialog([{ host: 'github', repo: 'CaffeineMC/sodium' }]);
		const preview = dialog.elem.querySelector('pre.language-json');
		const name = dialog.elem.querySelector('input');

		name.value = 'Family';
		name.dispatchEvent(new Event('input', { bubbles: true }));

		expect(JSON.parse(preview.querySelector('code').textContent).name).toBe('Family');
		expect(preview.querySelector('button').className).toContain('fa-copy');
		dialog.close();
	});
});

describe('what the instances page says of a job', () => {
	test('is what it is doing while it runs, and what it came to once done, without the marks ender puts on its lines', () => {
		expect(
			instances.jobLine({ title: 'Importing gist:abc', state: 'running', lines: [':: Reading the pack', ''] }),
		).toBe('Importing gist:abc: Reading the pack');
		expect(instances.jobLine({ title: 'Updating family', state: 'running', lines: [] })).toBe(
			'Updating family: starting',
		);
		expect(
			instances.jobLine({
				title: 'Updating family',
				state: 'done',
				code: 0,
				lines: [':: Updating family', 'ok Added sodium', '  sodium 0.6.0 -> 0.6.1', 'ok 1 mod updated'],
			}),
		).toBe('Updating family: 1 mod updated');
		expect(instances.jobLine({ title: 'Updating family', state: 'done', code: 0, lines: [':: Updating family'] })).toBe(
			'Updating family: done',
		);
		expect(instances.jobLine(undefined)).toBe('');
	});

	test('counts a long download as ender prints it, and says when the game is open rather than echo its log', () => {
		const installing = {
			title: 'Launching survival',
			state: 'running',
			lines: [':: Installing Minecraft 26.3 with fabric 0.20.1', '   assets     64/5147', '   assets     126/5147'],
		};

		expect(jobProgress(installing.lines).counted).toEqual({ label: 'assets', done: 126, total: 5147 });
		expect(instances.jobLine(installing)).toBe(
			'Launching survival: Installing Minecraft 26.3 with fabric 0.20.1, assets 126 of 5147',
		);

		const playing = {
			...installing,
			lines: [
				...installing.lines,
				':: Launching survival as Chase (offline)',
				'[12:00:01] [Render thread/INFO]: Setting user: Chase',
			],
		};

		expect(jobProgress(playing.lines)).toEqual({
			step: 'Launching survival as Chase (offline)',
			playing: true,
			counted: undefined,
		});
		expect(instances.jobLine(playing)).toBe('Playing survival as Chase (offline); closing the game ends this');
		expect(
			instances.jobLine({
				...playing,
				lines: ['!! The update did not run (403); launching with what is installed', ...playing.lines],
			}),
		).toBe(
			'Playing survival as Chase (offline); closing the game ends this. The update did not run (403); launching with what is installed',
		);
		expect(instances.jobLine({ ...playing, state: 'done', lines: [...playing.lines, 'ok survival closed'] })).toBe(
			'survival closed',
		);
	});

	test('is how it failed, in its own last words, when it did', () => {
		const failed = {
			title: 'Playing family',
			state: 'failed',
			code: 1,
			lines: [':: Starting', 'xx Java was not found'],
		};

		expect(instances.jobLine(failed)).toBe('Playing family failed (ender exited 1): Java was not found');
		expect(local.failureOf(failed)).toBe(
			'Playing family did not finish (ender exited 1): :: Starting\nxx Java was not found',
		);
		expect(local.failureOf({ ...failed, state: 'lost', error: 'ender web stopped answering' })).toBe(
			'ender web stopped answering',
		);
	});
});

test('writes what the maker adds only where given: byline, pinned loader, memory, optional mods, packs and servers', async () => {
	const { packOf, serversTyped, packsTyped } = await import('../client/packMaker');
	const items = [{ repo: 'a/b' }, { repo: 'c/d', host: 'codeberg' }];

	expect(packOf({ name: 'P', minecraft: '26.3', loader: 'fabric', items })).toEqual({
		format: 1,
		name: 'P',
		minecraft: '26.3',
		loader: 'fabric',
		mods: ['gh:a/b', 'cb:c/d'],
	});
	expect(
		packOf({
			name: 'P',
			minecraft: '26.3',
			loader: 'fabric',
			items,
			version: ' 2 ',
			author: 'Ada',
			loaderVersion: '0.20.1',
			memory: 6144,
			optional: new Set(['cb:c/d']),
			resourcepacks: 'mr:faithful-32x, gh:not/a-pack https://example.com/r.zip',
			shaderpacks: '',
			servers: 'Our place play.example.com:25570\nno address here!\n',
		}),
	).toEqual({
		format: 1,
		name: 'P',
		version: '2',
		author: 'Ada',
		minecraft: '26.3',
		loader: 'fabric',
		loaderVersion: '0.20.1',
		memory: 6144,
		mods: ['gh:a/b', { spec: 'cb:c/d', optional: true }],
		resourcepacks: ['mr:faithful-32x', 'https://example.com/r.zip'],
		servers: [{ name: 'Our place', address: 'play.example.com:25570' }],
	});
	expect(packOf({ name: 'V', minecraft: '26.3', loader: 'vanilla', items: [], loaderVersion: '1' })).not.toHaveProperty(
		'loaderVersion',
	);
	const { parseEnderPack } = await import('ender-launcher/enderPack');
	const full = packOf({
		name: 'P',
		minecraft: '26.3',
		loader: 'fabric',
		items,
		loaderVersion: '0.20.1',
		memory: 4096,
		optional: new Set(['gh:a/b']),
		resourcepacks: 'mr:faithful-32x',
		shaderpacks: 'https://example.com/s.zip',
		servers: 'Ours play.example.com',
	});

	expect(() => parseEnderPack(JSON.stringify(full))).not.toThrow();
	expect(serversTyped('justone')).toEqual([]);
	expect(packsTyped('mr:.. mr:ok')).toEqual(['mr:ok']);
});
