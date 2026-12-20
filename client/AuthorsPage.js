import { guidePage } from './GuidePage';
import { guideMarkup } from './guide';
import { authorsPath } from './ui';
import { AUTHORS_TITLE } from './pageTitle';

/** What a mod author's repository can hold for the index to make the most of. */
export default guidePage({ markup: guideMarkup, title: AUTHORS_TITLE, label: 'For authors', path: authorsPath });
