import { expect, test } from 'bun:test';

import { INDEX_ISSUES, crashOf, issueBody, suggestionOf } from 'ender-launcher/indexIssues';

import { answerOf } from '../src/submit';

const FORMS = {
	fund: 'fund.yml',
	release: 'release.yml',
	pack: 'pack.yml',
	mod: 'mod.yml',
	crash: 'crash.yml',
	suggest: 'suggest.yml',
};
const WORKFLOWS = {
	fund: 'interest.yml',
	release: 'interest.yml',
	pack: 'packs.yml',
	mod: 'mods.yml',
	crash: 'crashes.yml',
	suggest: 'suggestions.yml',
};

/** Each form of several fields: an answer as ender writes it, how the index reads it, and what it reads. */
const SEVERAL = {
	crash: {
		answer: { Rule: 'mixin', Mods: 'github:a/b 1.0', Game: 'Minecraft 26.3' },
		read: crashOf,
		expected: { rule: 'mixin', mods: [{ key: 'github:a/b', version: '1.0' }], game: 'Minecraft 26.3' },
	},
	suggest: {
		answer: { Mods: 'github:a/b\ncodeberg:c/d', Hours: '50' },
		read: suggestionOf,
		expected: { mods: ['github:a/b', 'codeberg:c/d'], hours: 50 },
	},
};

/** The title as a workflow's expression writes it, a quote doubled. */
const quoted = title => `'${title.replaceAll("'", "''")}'`;

test.each(Object.keys(INDEX_ISSUES))(
	"an issue ender files as %s has its form's title, and a workflow that knows it by that title",
	async kind => {
		const form = await Bun.file(`.github/ISSUE_TEMPLATE/${FORMS[kind]}`).text();
		const workflow = await Bun.file(`.github/workflows/${WORKFLOWS[kind]}`).text();
		const { title, labels, heading } = INDEX_ISSUES[kind];

		expect(form).toContain(`title: ${quoted(title)}`);
		expect(form).toContain(`labels: [${labels.join(', ')}]`);
		expect(workflow).toContain(`github.event.issue.title == ${quoted(title)}`);

		if (heading) {
			expect(form).toContain(`label: ${heading}`);
			expect(answerOf(issueBody(kind, 'github:a/b'), heading)).toBe('github:a/b');

			return;
		}

		// A form of several fields: each heading ender writes is one of the form's, and reads back
		const { answer, read, expected } = SEVERAL[kind];

		for (const field of Object.keys(answer)) expect(form).toContain(`label: ${field}`);
		expect(read(issueBody(kind, answer))).toEqual(expected);
	},
);
