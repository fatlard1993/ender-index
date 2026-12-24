import { afterAll, beforeAll, expect, test } from 'bun:test';

import { licenseIn } from '../client/licenseWords';
import { browser } from './dom';

const RAW = 'https://raw.githubusercontent.com/';
const mit = (await Bun.file(new URL('../LICENSE', import.meta.url)).text()).trim();
const notice = name =>
	`Copyright (c) 2026 me\n\nThis program is free software: you can redistribute it and/or modify it under the terms of the ${name} as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.`;

test('a license file is told by the license its opening names, the first where it speaks of others', () => {
	for (const [words, name] of [
		[mit, 'MIT'],
		[notice('GNU General Public License'), 'GPL-3.0'],
		[`${notice('GNU Lesser General Public License')} See the GNU General Public License.`, 'LGPL-3.0'],
		[
			'GNU GENERAL PUBLIC LICENSE\n Version 2, June 1991\n Some other software is covered by the GNU Lesser General Public License instead.',
			'GPL-2.0',
		],
		[
			'Licensed under the Apache License, Version 2.0; you may not use this file except in compliance with the License.',
			'Apache-2.0',
		],
		['Attribution-NonCommercial-ShareAlike 4.0 International', 'CC BY-NC-SA 4.0'],
		['Copyright (c) 2024 me\nAll rights reserved.', 'All rights reserved'],
	])
		expect(licenseIn(words)).toBe(name);
});

test("a license an author changed, or gave to a part of the mod, is left to its file as the author's own", () => {
	for (const words of [
		`${mit} The Software shall be used for Good, not Evil.`,
		`The mod is under the GNU Affero General Public License, version 3, with the following exception: linking.`,
		`Code: ${notice('GNU Lesser General Public License')} Assets: all rights reserved.`,
		`${notice('GNU General Public License')}${' '.repeat(3)}${'terms '.repeat(300)}As an addition you may link it with Minecraft.`,
		'All rights reserved. You may put it in a modpack.',
		'My license of common sense.',
		'',
	])
		expect(licenseIn(words)).toBeUndefined();
});

let restore;

beforeAll(() => {
	restore = browser({
		responses: {
			[`${RAW}me/named/HEAD/LICENSE.txt`]: mit,
			[`${RAW}me/own/HEAD/LICENSE`]: 'My license of common sense.',
		},
	});
});
afterAll(() => restore());

test("a license its host does not name is read from the license file and linked to it, never shown as the host's code for it", async () => {
	const { licenseOf } = await import('../client/license');
	const shown = async (repo, license) => {
		const [said] = licenseOf({ host: 'github', repo }, license);

		await new Promise(resolve => setTimeout(resolve, 60));

		return said && [said.elem.textContent, said.elem.querySelector('a')?.getAttribute('href'), said.elem.style.display];
	};

	expect(await shown('me/any', 'LGPL-3.0')).toEqual(['LGPL-3.0', undefined, '']);
	expect(await shown('me/named', 'NOASSERTION')).toEqual([
		'MIT',
		'https://github.com/me/named/blob/HEAD/LICENSE.txt',
		'',
	]);
	expect(await shown('me/own', 'NOASSERTION')).toEqual([
		'Its own license',
		'https://github.com/me/own/blob/HEAD/LICENSE',
		'',
	]);
	expect(await shown('me/none', 'NOASSERTION')).toEqual(['', undefined, 'none']);
	expect(licenseOf({ host: 'github', repo: 'me/none' }, undefined)).toEqual([]);
});
