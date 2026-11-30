import { describe, expect, test } from 'bun:test';

import { projectsById } from '../src/curseforge';

describe("CurseForge's projects", () => {
	test('asks nothing without a key', async () => {
		let asked = false;
		const fetching = async () => {
			asked = true;
		};

		expect(await projectsById(['238222'], { key: '', fetching })).toEqual(new Map());
		expect(asked).toBe(false);
	});

	test('asks for numeric ids with the key, a hundred to a request, and keeps what each project says', async () => {
		const requests = [];
		const fetching = async (url, init) => {
			const { modIds } = JSON.parse(init.body);

			requests.push({ url, key: init.headers['x-api-key'], count: modIds.length });

			return Response.json({
				data: modIds
					.filter(id => id === 238222)
					.map(id => ({
						id,
						name: 'Just Enough Items',
						summary: 'View items and recipes',
						logo: { thumbnailUrl: 'https://media.forgecdn.net/jei.png' },
						links: { sourceUrl: 'https://github.com/mezz/JustEnoughItems', websiteUrl: '' },
					})),
			});
		};
		const ids = ['jei', '238222', ...Array.from({ length: 150 }, (_, at) => String(at + 1))];
		const found = await projectsById(ids, { key: 'k', fetching });

		expect(requests).toEqual([
			{ url: 'https://api.curseforge.com/v1/mods', key: 'k', count: 100 },
			{ url: 'https://api.curseforge.com/v1/mods', key: 'k', count: 51 },
		]);
		expect(found).toEqual(
			new Map([
				[
					'238222',
					{
						title: 'Just Enough Items',
						summary: 'View items and recipes',
						icon: 'https://media.forgecdn.net/jei.png',
						source: 'https://github.com/mezz/JustEnoughItems',
					},
				],
			]),
		);
	});

	test('fails on an answer that is not one, for the crawl to leave the mods as named', async () => {
		const fetching = async () => new Response('', { status: 403 });

		await expect(projectsById(['1'], { key: 'k', fetching })).rejects.toThrow('CurseForge 403');
	});
});
