import { guidePage } from './GuidePage';
import { findingsMarkup } from './guide';
import { findingsPath } from './ui';
import { FINDINGS_TITLE } from './pageTitle';

/** What each finding of a scan means: for a player deciding about a mod, and for its author answering one. */
export default guidePage({
	markup: findingsMarkup,
	title: FINDINGS_TITLE,
	label: 'Findings',
	path: findingsPath,
});
