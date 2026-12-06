import { expect, test } from 'bun:test';

import { repositoryGone } from '../src/crawl';

test('a repository deleted, or blocked by its host for legal reasons, is gone; one that answers otherwise is not', () => {
	expect(repositoryGone(404)).toBe(true);
	expect(repositoryGone(451)).toBe(true);
	expect(repositoryGone(403)).toBe(false);
	expect(repositoryGone(500)).toBe(false);
	expect(repositoryGone(undefined)).toBe(false);
});
