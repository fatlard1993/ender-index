import siteIcon from './favicon.svg' with { type: 'text' };

/** Where the site is public, which a badge in a repository's readme links to wherever its markdown was copied. */
export const SITE = 'https://fatlard1993.github.io/ender-index/';

export const BADGE_FILE = 'badge.svg';

/** The markdown for a readme: the badge, linking to a page of the public site, as a route names it. */
export const badgeMarkdown = route =>
	`[![Listed on ender index](${SITE}${BADGE_FILE})](${new URL(route.replace(/^\//, ''), SITE).href})`;

const LABEL = 'ender index';

const MESSAGE = 'listed';

/**
 * The badge, sized as the badges a readme already carries: the site's icon and name, then "listed" in its teal. Text
 * is fitted to a width, since a readme's viewer draws it in whatever font it has.
 */
export const badgeSvg = () => {
	const icon = siteIcon.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
	const labelWidth = 92;
	const messageWidth = 44;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${labelWidth + messageWidth}" height="20" role="img" aria-label="${LABEL}: ${MESSAGE}">
	<title>${LABEL}: ${MESSAGE}</title>
	<clipPath id="r"><rect width="${labelWidth + messageWidth}" height="20" rx="3"/></clipPath>
	<g clip-path="url(#r)">
		<rect width="${labelWidth}" height="20" fill="#243041"/>
		<rect x="${labelWidth}" width="${messageWidth}" height="20" fill="#2bb3a0"/>
	</g>
	<g transform="translate(4 3) scale(0.875)" shape-rendering="crispEdges">${icon}</g>
	<g font-family="Verdana, DejaVu Sans, Geneva, sans-serif" font-size="11">
		<text x="22" y="14" fill="#ffffff" textLength="${labelWidth - 28}" lengthAdjust="spacingAndGlyphs">${LABEL}</text>
		<text x="${labelWidth + 5}" y="14" fill="#062a25" font-weight="700" textLength="${messageWidth - 10}" lengthAdjust="spacingAndGlyphs">${MESSAGE}</text>
	</g>
</svg>
`;
};
