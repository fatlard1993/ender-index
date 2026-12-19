import { extname, join } from 'node:path';

import { serve, serveStatic } from '@vanilla-bean/components/app';
import { KEYLESS, REFUSED, collect, keyedUrl, newKey, refusal, webApi } from 'ender-launcher/web';

const BUILD = join(import.meta.dir, '..', 'client', 'build');

export const PORT = Number(process.env.PORT ?? 7460);

const ENDER = process.env.ENDER ?? 'ender';

export { SPEC, refusal } from 'ender-launcher/web';

/** This run's key, which the page is handed in the address this server prints, as ender web hands its own. */
export const KEY = newKey();

/** The ender on PATH, or ENDER: this server runs the site from its source, beside whatever ender is installed. */
const command = args => [ENDER, ...args];

const api = webApi({ command });

/**
 * vbc's serve refuses a write whose origin is not its host, but a name rebound to this address is its own host, and
 * this server runs ender: refusal holds the host to this machine first, and the API to the page holding the key.
 */
export const handle = async (request, { root = BUILD } = {}) => {
	const refused = refusal(request, { port: PORT, key: KEY });

	if (refused === KEYLESS) return Response.json({ error: KEYLESS }, { status: 403 });
	if (refused) return new Response(REFUSED, { status: 403 });

	return (
		(await api(request)) ??
		(await serveStatic(request, { root })) ??
		(extname(new URL(request.url).pathname) === ''
			? await serveStatic(new Request(new URL('/', request.url)), { root })
			: undefined) ??
		new Response('Not found', { status: 404 })
	);
};

if (import.meta.main) {
	const { code, stdout, stderr } = await collect(command(['ls', '--json'])).catch(error => ({
		code: 1,
		stderr: error.message,
	}));

	if (code !== 0) {
		console.error(
			`ender did not list its instances as JSON (${stderr || stdout || `is "${ENDER}" on PATH?`}). An ender older than ls --json cannot be managed from here; update it and run this again.`,
		);
		process.exit(1);
	}

	await serve({ hostname: '127.0.0.1', port: PORT, router: handle, build: { publicPath: '' } });

	console.log(`The index, managing this machine's instances, is at ${keyedUrl(PORT, KEY)}`);
}
