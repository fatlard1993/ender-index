/** Text made safe to put between HTML tags. */
export const text = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Text made safe to put in an HTML attribute's double quotes. */
export const attribute = value => text(value).replaceAll('"', '&quot;');
