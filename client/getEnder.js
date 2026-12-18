/** What getting ender takes, as the Get ender page shows it and the page's plain HTML says it. */

const SCRIPTS = 'https://raw.githubusercontent.com/fatlard1993/ender-launcher/main';

const RELEASE = 'https://github.com/fatlard1993/ender-launcher/releases/latest/download';

/** How ender installs in one line, by the shell each system runs it in. */
export const INSTALLS = {
	unix: { label: 'Linux or macOS', command: `curl -fsSL ${SCRIPTS}/install.sh | sh` },
	windows: { label: 'Windows, in PowerShell', command: `irm ${SCRIPTS}/install.ps1 | iex` },
};

export const BREW = 'brew install fatlard1993/tap/ender';

/**
 * What a system downloads to install ender without a terminal, and what its first open asks, since neither is signed.
 * A Mac's chip is not in its user agent, so both builds are offered.
 */
export const DOWNLOADS = {
	mac: {
		label: 'macOS',
		// Bun's macOS runtime, which every ender binary carries, will not load on anything older
		requires: 'macOS 13 (Ventura) or later',
		files: [
			{ label: 'Download for Apple silicon (M1 and later)', href: `${RELEASE}/Ender-mac-arm64.dmg` },
			{ label: 'Download for an Intel Mac', href: `${RELEASE}/Ender-mac-x64.dmg` },
		],
		steps:
			'Open the disk image and drag Ender into Applications. It is not signed by an Apple developer id, so the first time you open it macOS refuses; open System Settings, then Privacy & Security, and choose Open Anyway beside Ender. It opens normally after that.',
	},
	windows: {
		label: 'Windows',
		files: [{ label: 'Download the installer', href: `${RELEASE}/Ender-Setup.exe` }],
		steps:
			'It is not signed, so SmartScreen says Windows protected your PC; choose More info, then Run anyway. It installs for you alone, with no administrator prompt, and puts ender on your PATH for terminals opened afterwards.',
	},
};

/** Which system a browser's user agent is on: Windows, a Mac, or another with sh. */
export const systemOf = (userAgent = '') => {
	if (/windows/i.test(userAgent)) return 'windows';
	if (/macintosh|mac os x/i.test(userAgent)) return 'mac';

	return 'linux';
};

/** The one-line install a system's terminal runs. */
export const installFor = system => INSTALLS[system === 'windows' ? 'windows' : 'unix'];

export const ABOUT_ENDER =
	'ender is the launcher this index is made for: it installs the mods and packs listed here, and what they need, into Minecraft instances it keeps. It is one file, with nothing else to install; it fetches the Java each game version needs itself.';

export const THE_ICON =
	'However you install it, you get an Ender icon. Opening it shows this index in your browser with your own instances beside it, where you make them, add mods and launch the game. It runs quietly while the page is open, and stops by itself a while after you close it.';

export const THE_SCRIPT =
	'It downloads the build for your system, checks it against the sha256 its release lists, and installs nothing that differs. It adds the Ender icon to your app menu, and if the folder it installs to is not on your PATH yet, it prints the line that puts it there. ender upgrade brings it up to date later.';

/** What an invite to a pack says of ender, to someone who has never heard of it. */
export const ABOUT_INVITE =
	'Someone sent you this Minecraft modpack to play together. ender is a free program that installs Minecraft with the same game version, loader and mods they play, and when they change the pack, ender update brings the change to yours. It runs on Windows, macOS and Linux, and fetches the Java the game needs by itself.';
