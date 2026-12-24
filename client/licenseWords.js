/** How much of a license file says which it is: its title or its notice, before most of the terms. */
const OPENING = 1200;

const NAMES = [
	['AGPL', /GNU Affero General Public License/i],
	['LGPL', /GNU (Lesser|Library) General Public License/i],
	['GPL', /GNU General Public License/i],
	['Apache-2.0', /Apache License,? Version 2\.0/i],
	['CC0-1.0', /\bCC0 1\.0 Universal/i],
	['CC BY-NC-SA 4.0', /Attribution-NonCommercial-ShareAlike 4\.0|\bCC BY-NC-SA 4\.0/i],
	['CC BY-NC-ND 4.0', /Attribution-NonCommercial-NoDerivatives 4\.0|\bCC BY-NC-ND 4\.0/i],
	['CC BY-NC 4.0', /Attribution-NonCommercial 4\.0|\bCC BY-NC 4\.0/i],
	['CC BY-ND 4.0', /Attribution-NoDerivatives 4\.0|\bCC BY-ND 4\.0/i],
];

/** What the licenses' own openings say in words that, from anyone else, change one. */
const STANDARD =
	/except in compliance with the License|supplemented by the additional permissions listed below|excepted by the additional permissions|modified (source )?versions?/gi;

/** Words that change a license, or keep it to a part of the mod, so that its name alone would say what is not so. */
const CHANGED =
	/\bexcept(ion|ions|ing|ed)?\b|\badditional (terms|conditions|permissions?)\b|\bcommons clause\b|\bmodified\b|\bappl(y|ies) (only )?to\b|\bunless noted\b|\b(code|assets|textures|art|music) ?:/i;

/** The same, past the opening, where a license's own terms allow for exceptions of their own. */
const CHANGED_LATER = /\bcommons clause\b|\blinking exception\b|\bMinecraft\b/i;

/** MIT's own words after its title and its copyright: one word more or fewer is somebody's own license. */
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
"AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** How much may stand before them, as its title and its copyright do. */
const MIT_BEFORE = 250;

const lettersOf = words => words.toLowerCase().replaceAll(/[^a-z]/g, '');

const plainMIT = words => {
	const letters = lettersOf(words);
	const terms = lettersOf(MIT);

	return letters.endsWith(terms) && letters.length - terms.length <= MIT_BEFORE;
};

/**
 * The license a file's words are, where its opening names one and nothing there changes it; undefined for an author's
 * own terms, which only the file can tell. The first one named is it: the terms of each speak of the others.
 */
export const licenseIn = words => {
	const flat = words.replaceAll(/[\s*#/]+/g, ' ').trim();
	const opening = flat.slice(0, OPENING);

	if (CHANGED.test(opening.replaceAll(STANDARD, '')) || CHANGED_LATER.test(flat.slice(OPENING))) return undefined;
	if (plainMIT(flat)) return 'MIT';

	const [first] = NAMES.map(([name, pattern]) => ({ name, at: opening.search(pattern) }))
		.filter(({ at }) => at >= 0)
		.toSorted((a, b) => a.at - b.at);

	if (first?.name.endsWith('GPL')) {
		const version = opening.slice(first.at).match(/version ([23](?:\.1)?)\b/i)?.[1];

		return version && `${first.name}-${version.includes('.') ? version : `${version}.0`}`;
	}

	if (first) return first.name;

	return /^(copyright\b.{0,120}?)?all rights reserved\.?$/i.test(flat) ? 'All rights reserved' : undefined;
};
