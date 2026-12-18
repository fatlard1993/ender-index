import { expect, test } from 'bun:test';

import { keptCopy } from '../scripts/keepNewer';

const read = (...published) => ({ releases: published.map((at, index) => ({ tag: `v${index}`, published: at })) });

test('a record two writers changed keeps the copy that read the newer release, the writer winning a tie', () => {
	const before = read('2026-12-18T03:35:27Z');
	const after = read('2026-12-18T18:53:57Z', '2026-12-18T03:35:27Z');

	expect(keptCopy(before, after)).toBe('branch');
	expect(keptCopy(after, before)).toBe('writer');
	expect(keptCopy(before, read('2026-12-18T03:35:27Z'))).toBe('writer');
	expect(keptCopy({ releases: [] }, { releases: [] })).toBe('writer');
});
