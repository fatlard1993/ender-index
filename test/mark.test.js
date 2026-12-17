import { describe, expect, test } from 'bun:test';

describe("the index's mark", () => {
	test("is the launcher's own icon, so the site and the app never show different marks", async () => {
		const launcher = await Bun.file(new URL('../node_modules/ender-launcher/assets/ender.svg', import.meta.url)).text();
		const favicon = await Bun.file(new URL('../client/favicon.svg', import.meta.url)).text();

		expect(favicon.trim()).toBe(launcher.trim());
	});
});
