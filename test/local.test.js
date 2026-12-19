import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { KEYLESS, REFUSED } from 'ender-launcher/web';

import { KEY, SPEC, handle, refusal } from '../scripts/local';

const allowed = (request, port) => refusal(request, { port, key: KEY }) === undefined;

const request = (path, { method = 'GET', host = 'localhost:7460', origin, key = KEY } = {}) =>
	new Request(`http://${host}${path}`, {
		method,
		headers: { host, ...(origin ? { origin } : {}), ...(key ? { 'x-ender-key': key } : {}) },
		...(method === 'POST' ? { body: '{}' } : {}),
	});

describe('the local server', () => {
	test('answers a page served from this machine', () => {
		expect(allowed(request('/api/instances'), 7460)).toBe(true);
		expect(allowed(request('/api/instances/a/add', { method: 'POST', origin: 'http://localhost:7460' }), 7460)).toBe(
			true,
		);
	});

	test("refuses another site's page asking it to change an instance", () => {
		expect(allowed(request('/api/instances/a/add', { method: 'POST', origin: 'https://evil.example' }), 7460)).toBe(
			false,
		);
		expect(allowed(request('/api/instances/a/add', { method: 'POST' }), 7460)).toBe(false);
	});

	test('refuses another site trusting a jar, or a rebound name doing it, before ender is asked anything', async () => {
		const trust = init =>
			handle(
				new Request(`http://${init.host ?? 'localhost:7460'}/api/trust`, {
					method: 'POST',
					headers: { host: 'localhost:7460', 'content-type': 'application/json', 'x-ender-key': KEY, ...init },
					body: JSON.stringify({ sha256: 'ab'.repeat(32) }),
				}),
			);

		expect((await trust({ origin: 'https://evil.example' })).status).toBe(403);
		expect((await trust({ host: 'evil.example:7460', origin: 'http://evil.example:7460' })).status).toBe(403);
		expect((await trust({})).status).toBe(403);
	});

	test("refuses a program on this machine that names this page's host and origin but has not got the key", async () => {
		const forged = { method: 'POST', origin: 'http://localhost:7460' };

		expect(refusal(request('/api/instances/a/add', { ...forged, key: '' }), { port: 7460, key: KEY })).toBe(KEYLESS);
		expect(
			refusal(request('/api/instances/a/add', { ...forged, key: 'ab'.repeat(32) }), { port: 7460, key: KEY }),
		).toBe(KEYLESS);
		expect(
			refusal(request('/api/instances/a/add', { ...forged, key: '', host: 'evil.example:7460' }), {
				port: 7460,
				key: KEY,
			}),
		).toBe(REFUSED);

		const answer = await handle(request('/api/instances', { key: '' }));

		expect(answer.status).toBe(403);
		expect((await answer.json()).error).toBe(KEYLESS);
	});

	test('refuses a name rebound to this address', () => {
		expect(allowed(request('/api/instances', { host: 'evil.example:7460' }), 7460)).toBe(false);
	});

	test('adds only what search writes, never a path or a url', () => {
		expect(SPEC.test('gh:owner/repo')).toBe(true);
		expect(SPEC.test('gl:group/sub/project')).toBe(true);
		expect(SPEC.test('mr:sodium')).toBe(true);
		expect(SPEC.test('./evil.jar')).toBe(false);
		expect(SPEC.test('https://evil.example/x.jar')).toBe(false);
		expect(SPEC.test('gh:owner/repo --instance other')).toBe(false);
		expect(SPEC.test('gh:../../etc')).toBe(false);
	});

	test('names an instance only by a plain name, never a path', async () => {
		expect((await handle(request('/api/instances/.hidden'))).status).toBe(400);
		expect((await handle(request('/api/instances/%2e%2e'))).status).toBe(404);
	});

	test("answers a page's path with the site, whose script shows it, and a missing file with nothing", async () => {
		const root = await mkdtemp(join(tmpdir(), 'ender-index-site-'));

		try {
			await Bun.write(join(root, 'index.html'), '<!doctype html><title>index</title>');

			expect(await (await handle(request('/mod/github/a/b'), { root })).text()).toBe(
				'<!doctype html><title>index</title>',
			);
			expect((await handle(request('/missing.js'), { root })).status).toBe(404);
		} finally {
			await rm(root, { recursive: true });
		}
	});

	test('serves nothing outside the build', async () => {
		expect((await handle(request('/../../package.json'))).status).toBe(404);
		expect((await handle(request('/%2e%2e/%2e%2e/package.json'))).status).toBe(404);
	});
});
