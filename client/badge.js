import siteIcon from './favicon.svg' with { type: 'text' };

/** Where the site is public, which a badge in a repository's readme links to wherever its markdown was copied. */
export const SITE = 'https://fatlard1993.github.io/ender-index/';

export const BADGE_FILE = 'badge.svg';

/** The markdown for a readme: the badge, linking to a page of the public site, as a route names it. */
export const badgeMarkdown = route =>
	`[![${BADGE_TEXT}](${SITE}${BADGE_FILE})](${new URL(route.replace(/^\//, ''), SITE).href})`;

/** What the badge says, as a store's badge does: where to get the mod. */
export const BADGE_TEXT = 'Get it on ender index';

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

/**
 * The badge, as a store's badge and in the Get ender button's colors: the site's icon, then "get it on" over the site's
 * name. It links to the mod's page, which holds the command that installs it, its jars and what it needs. Its width
 * leaves room for the widest font a reader's system may draw it in, since an image's text is never fitted to it.
 */
export const badgeSvg = () => {
	const icon = siteIcon.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

	return `<svg xmlns="http://www.w3.org/2000/svg" width="178" height="44" viewBox="0 0 178 44" role="img" aria-label="${BADGE_TEXT}">
	<title>${BADGE_TEXT}</title>
	<rect x="1" y="1" width="176" height="42" rx="9" fill="#0b4d47" stroke="#1ba08f" stroke-width="2"/>
	<g transform="translate(9 8) scale(1.75)" shape-rendering="crispEdges">${icon}</g>
	<g font-family="${FONT}" fill="#ffffff">
		<text x="46" y="18" font-size="10" font-weight="600" letter-spacing="1" fill="#c8f7ef">GET IT ON</text>
		<text x="45" y="35" font-size="18" font-weight="700">ender index</text>
	</g>
</svg>
`;
};
