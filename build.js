// Builds the static site from content/<lang>.json: per language a home page, the use-case
// pages, a download page and a "what's new" page, with their SEO tags, the links between
// languages and the sitemap; plus a 404 page.
// content/changelog.md is a copy of the app's CHANGELOG.md, content/releases.json lists the
// published versions (the first one is the latest, with the SHA-256 of its installers).
// content/calculator.json holds a page that exists in some languages only (see hasPage).
// Run: node build.js   (then: node check.js, and node --test for the calculator and the checks themselves)
// The generated .html files are committed: GitHub Pages serves the repository as it is.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const calculator = require('./assets/calculator.js');

const ROOT = __dirname;
const BASE = 'https://avaldownloader.com/';
const RELEASES = 'https://github.com/brahman1/DownloaderWebSite/releases/latest';
const DOWNLOAD = `${RELEASES}/download/Aval_Setup.exe`;
/** The extension as a .zip, for installing it by hand. The app's own guided installation is the main path. */
const EXTENSION = `${RELEASES}/download/Aval_Extension.zip`;
// The extension's page on Mozilla's add-on store: the Firefox card of the browsers links to it (its "link" text).
const FIREFOX = 'https://addons.mozilla.org/addon/aval-downloader/';
const browserCard = item => `<div><dt>${esc(item.t)}</dt><dd>${esc(item.d)}${item.link ? ` <a href="${FIREFOX}" rel="noopener">${esc(item.link)}</a>` : ''}</dd></div>`;
/** Mac disk images, signed and notarized; the app's updater looks for these exact names. */
const MAC = { arm64: `${RELEASES}/download/Aval_macOS_arm64.dmg`, x64: `${RELEASES}/download/Aval_macOS_x64.dmg` };
/** Linux packages (64-bit): the AppImage for every distribution, the .deb for Debian and Ubuntu. */
const LINUX = { appimage: `${RELEASES}/download/Aval_Linux_x86_64.AppImage`, deb: `${RELEASES}/download/Aval_Linux_amd64.deb` };
/** First language is the default one, served at the root. */
const ORDER = ['en', 'fr', 'de', 'es', 'pt-br'];
const PAGE_KEYS = ['twitch', 'live', 'idm', 'youtube', 'kick', 'social'];
/** Pages that are not use-case pages; download is not indexed (it starts the download). */
const EXTRA_KEYS = ['download', 'changelog'];
/** Pages written in some languages only, each from content/<key>.json: { "<language>": { slug, title, … } }. */
const PARTIAL_KEYS = ['calculator'];
const RELEASES_DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'releases.json'), 'utf8'));
const LATEST = RELEASES_DATA[0];
/** The app speaks English and French: other languages show the English screenshots. */
const SHOT_LANG = { fr: 'fr' };
const YEAR = 2026;

const fileName = url => url.slice(url.lastIndexOf('/') + 1);
/**
 * The five installers. The id is the fragment of the download page (#windows, #mac-arm64...):
 * the home page links to it, and the app and older links rely on these exact names.
 */
const FILES = [
  { id: 'windows', os: 'windows', url: DOWNLOAD, hash: release => release.sha256 },
  { id: 'mac-arm64', os: 'mac', url: MAC.arm64, hash: release => release.mac && release.mac.arm64 },
  { id: 'mac-x64', os: 'mac', url: MAC.x64, hash: release => release.mac && release.mac.x64 },
  { id: 'linux-appimage', os: 'linux', url: LINUX.appimage, hash: release => release.linux && release.linux[fileName(LINUX.appimage)] },
  { id: 'linux-deb', os: 'linux', url: LINUX.deb, hash: release => release.linux && release.linux[fileName(LINUX.deb)] },
];
/** Aval Pro prices: the only place they are written. {year} and {life} in the pricing texts are replaced by them. */
const PRICING = { year: 19, life: 39, currency: 'EUR' };
/** What each version allows, as in the app (electron/plan.js). check.js holds every text about it to these numbers. */
const LIMITS = {
  free: { height: 1080, downloads: 2, channels: 1, lives: 1 },
  pro: { downloads: 10, channels: 50, lives: 10, downloadsByDefault: 3 },
};
// One identifier for the site as a whole: only the root page describes it, so that search engines read a single name.
const SITE_ID = `${BASE}#website`;
// The official profile of the app (it names avaldownloader.com as its site).
const X_HANDLE = '@avaldownloader';
const X_PROFILE = 'https://x.com/avaldownloader';
// The official accounts of Aval, in the order the footer shows them. Each one names avaldownloader.com as its site.
const PROFILES = [
  { name: 'X', url: X_PROFILE },
  { name: 'YouTube', url: 'https://www.youtube.com/@avaldownloader' },
  { name: 'TikTok', url: 'https://www.tiktok.com/@avaldownloader' },
  { name: 'Instagram', url: 'https://www.instagram.com/avaldownloader/' },
  { name: 'Trustpilot', url: 'https://www.trustpilot.com/review/avaldownloader.com' },
];
// The visit counter (GoatCounter): no cookie, no IP address stored, totals per hour. `code` is the name chosen
// for the account (<code>.goatcounter.com); empty, no page has the counter. stats.html holds the same name.
// The script is a copy of https://gc.zgo.at/count.v5.js (ISC licence), unchanged: the site loads nothing from
// another site, it only sends the count. check.js compares the copy with the hash GoatCounter publishes.
// privacy.html (section 9) and the FAQ of the home pages say what it does: change them together.
const VISITS = {
  code: 'aval',
  script: 'assets/goatcounter.js',
  sha384: 'atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ',
  // The calculator says that nothing is sent: it is not counted.
  skip: ['calculator'],
};
/** True for the text of the visit counter, to the last character: the only script allowed to send something. */
const isVisitCounter = code => crypto.createHash('sha384').update(code.replace(/\r\n/g, '\n')).digest('base64') === VISITS.sha384;
// A link to a file tells the counter it was clicked ("download-windows"...): the only count of the downloads started
// from the site, since GitHub's own also holds the updates made by the app and the robots.
const clicked = id => (VISITS.code ? ` data-goatcounter-click="download-${id}" data-goatcounter-title="${id}"` : '');
const visitCounter = (key, up) => (VISITS.code && !VISITS.skip.includes(key) ? `
  <script data-goatcounter="https://${VISITS.code}.goatcounter.com/count" async src="${up}${VISITS.script}"></script>` : '');
// The picture shown when a link is shared: the logo, the name and the queue. Its text is short and in English on every page.
const SHARE_IMAGE = { file: 'assets/og.png', type: 'image/png', width: 1200, height: 630 };
/**
 * The demonstration video of the home page. Its length is read from the file itself (see mp4Seconds),
 * so replacing the file is enough. chapters: where each step listed under the player starts, in seconds,
 * in the order of home.demo.video.steps. lang: the language of the interface shown in the video.
 */
// The 16-second clip of the browser extension, shown on the IDM page. English on-screen text.
const EXTENSION_VIDEO = { file: 'assets/video/aval-extension-en.mp4', poster: 'assets/video/aval-extension-en-poster.webp', lang: 'en' };
const VIDEO = { file: 'assets/video/aval-demo-en.mp4', poster: 'assets/video/aval-demo-en-poster.webp', lang: 'en', chapters: [3, 6, 16, 21, 34] };
/**
 * Mentions of Aval by others, shown between the features and the downloads. Empty: the section is not
 * generated at all. Add an entry only with the author's agreement, and nothing they did not write:
 * { source: 'X', author: '@name', url: 'https://…', date: 'YYYY-MM-DD', approved: true }
 */
const MENTIONS = [];
/** The three entries of the home "uses" section, each bound to the guide it opens. */
const USE_ENTRIES = [{ id: 'live', page: 'live' }, { id: 'videos', page: 'twitch' }, { id: 'files', page: 'idm' }];
/** Sites named under the "videos" entry, each with the guide that covers it. */
const PLATFORM_GUIDES = [['Twitch', 'twitch'], ['YouTube', 'youtube'], ['Kick', 'kick'], ['TikTok', 'social'], ['Instagram', 'social'], ['X', 'social'], ['Facebook', 'social']];
/** Features of the compact list that need Aval Pro (see the pricing table), by icon id. */
const PRO_FEATURES = new Set(['clock', 'search', 'check']);
/** Illustration of each guide: a region of one of the two screenshots (see the .crop-* rules in style.css). */
const GUIDE_FIGURE = { twitch: 'queue', live: 'channels', idm: 'files', youtube: 'mix', kick: 'queue', social: 'mix' };

const LOGO_PATH = 'M5 3.5c0 7 7 6 7 12.5M12 3.5V16M19 3.5c0 7-7 6-7 12.5M7.5 15.5 12 20.5l4.5-5';
const ICONS = {
  tray: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M3 20h18M16 12h2"/>',
  extension: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  queue: '<path d="M3 6h18M3 12h12M3 18h6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.47 20 20M8.12 8.12 12 12"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  down: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
};

const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svg = (inner, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const logo = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${LOGO_PATH}"/></svg>`;
const DOWN_ICON = svg(ICONS.down, 18);
const PLAY_ICON = '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2.5 1.2v9.6a.6.6 0 0 0 .92.5l7.3-4.8a.6.6 0 0 0 0-1l-7.3-4.8a.6.6 0 0 0-.92.5z"/></svg>';
/** The download button's label: Windows by default, Mac on a Mac, Linux on Linux, and no installer on a phone. */
const ctaLabel = ui => `<span class="only-win">${esc(ui.cta)}</span><span class="only-mac">${esc(ui.ctaMac)}</span><span class="only-linux">${esc(ui.ctaLinux)}</span><span class="only-mobile">${esc(ui.ctaMobile)}</span>`;
/**
 * The icons of a page. Same files for every language, all drawn from assets/favicon.svg:
 * favicon.ico (16, 32, 48 px) for old browsers and for robots that ask for it at the root,
 * the SVG for browsers, 96 and 192 px PNGs for search results and Android, 180 px for iOS.
 * `to` is the way up to the root ('', '../', or BASE on the 404 page, shown at any depth).
 */
const iconLinks = to => `  <link rel="icon" href="${to}favicon.ico" sizes="16x16 32x32 48x48">
  <link rel="icon" type="image/svg+xml" href="${to}assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="96x96" href="${to}assets/favicon-96.png">
  <link rel="icon" type="image/png" sizes="192x192" href="${to}assets/icon-192.png">
  <link rel="apple-touch-icon" sizes="180x180" href="${to}assets/apple-touch-icon.png">`;
/**
 * A text of the content files, escaped, with its links: [words](page:live) leads to a page of the site in the
 * same language, [words](https://…) to a source. Nothing else is interpreted, and what looks like a link
 * without being one of these two (unknown page, parenthesis in the address) stops the build.
 */
function rich(content, up, text) {
  const written = esc(text).replace(/\[([^\[\]]+)\]\((?:page:([a-z]+)|(https:\/\/[^()\s]+))\)(?!\))/g, (match, words, key, address) => {
    if (key && !hasPage(content, key)) throw new Error(`${content.lang.code}: "${words}" links to the page "${key}", which does not exist in this language`);
    return key ? `<a href="${(up + dirOf(content, key)) || './'}">${words}</a>` : `<a href="${address}" rel="noopener">${words}</a>`;
  });
  if (/\]\(/.test(written)) throw new Error(`${content.lang.code}: a link of this text cannot be read: ${text}`);
  return written;
}
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const megabytes = bytes => Math.round(bytes / 1048576);
const money = (content, amount) => new Intl.NumberFormat(content.lang.hreflang, { style: 'currency', currency: PRICING.currency, maximumFractionDigits: 0 }).format(amount);
/** Replaces {year}, {life} and {version} in a content text (already escaped or not: the values need no escaping). */
const fill = (content, text) => text.replace(/\{year\}/g, money(content, PRICING.year)).replace(/\{life\}/g, money(content, PRICING.life)).replace(/\{version\}/g, LATEST.version);
const longDate = (content, date) => new Intl.DateTimeFormat(content.lang.hreflang, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
/** A hash in groups of eight characters: easier to compare by eye, and still one word when copied. */
const hashCode = hash => `<code class="hash">${hash.match(/.{1,8}/g).map(part => `<span>${esc(part)}</span>`).join('<wbr>')}</code>`;

/** Length of an MP4 file in seconds, read from its "mvhd" box: the site shows it next to the play command. */
function mp4Seconds(file) {
  const data = fs.readFileSync(file);
  const box = (type, from, to) => {
    for (let at = from; at + 8 <= to;) {
      let size = data.readUInt32BE(at);
      const header = size === 1 ? 16 : 8;
      if (size === 1) size = Number(data.readBigUInt64BE(at + 8));
      if (size === 0) size = to - at;
      if (data.toString('latin1', at + 4, at + 8) === type) return [at + header, at + size];
      at += size;
    }
    throw new Error(`${file}: no "${type}" box, is it an MP4 file?`);
  };
  const [at] = box('mvhd', ...box('moov', 0, data.length));
  const wide = data[at] === 1;
  return (wide ? Number(data.readBigUInt64BE(at + 24)) : data.readUInt32BE(at + 16)) / data.readUInt32BE(at + (wide ? 20 : 12));
}
/** 42.3 seconds → "0:42". */
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** File sizes: French writes "Mo", like the app does in that language. */
const sizeUnit = content => (content.lang.code === 'fr' ? 'Mo' : 'MB');

/**
 * French typography: the space before ? ! : ; » and after « must not break, or the sign starts a line
 * alone. Only the text of the page is touched, never a tag, an attribute or a script.
 */
function frenchSpaces(html) {
  return html.replace(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>)|([^<]+)/g, (match, tag, text) => (tag ? tag : text.replace(/ ([?!:;»])/g, '&nbsp;$1').replace(/« /g, '«&nbsp;')));
}

function loadContent() {
  const all = ORDER.map(code => JSON.parse(fs.readFileSync(path.join(ROOT, 'content', `${code}.json`), 'utf8')));
  for (const key of PARTIAL_KEYS) {
    const versions = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', `${key}.json`), 'utf8'));
    // Not enumerable: check.js compares the languages key by key, and this page is not in all of them.
    for (const content of all) if (versions[content.lang.code]) Object.defineProperty(content, key, { value: versions[content.lang.code] });
  }
  return all;
}
const pageOf = (content, key) => (PAGE_KEYS.includes(key) ? content.pages[key] : ['home', ...EXTRA_KEYS, ...PARTIAL_KEYS].includes(key) ? content[key] : undefined);
/** Whether a page exists in a language: only those are linked, announced to search engines and listed. */
const hasPage = (content, key) => Boolean(pageOf(content, key));
const versionsOf = (all, key) => all.filter(content => hasPage(content, key));
/** The guides to propose: the use-case pages, and the calculator where it exists. */
const guideKeys = content => [...PAGE_KEYS, ...PARTIAL_KEYS.filter(key => hasPage(content, key))];

/** Folder of a page, relative to the site root ('' for the English home page). */
function dirOf(content, key) {
  const prefix = content.lang.code === ORDER[0] ? '' : `${content.lang.code}/`;
  if (key === 'home') return prefix;
  return `${prefix}${pageOf(content, key).slug}/`;
}
const urlOf = (content, key) => BASE + dirOf(content, key);
/** Path from a page back to the site root ('' or '../' or '../../'). */
const upOf = (content, key) => '../'.repeat(dirOf(content, key).split('/').length - 1);

function head(all, content, key, page, extra, noindex = false) {
  const up = upOf(content, key);
  const alternates = versionsOf(all, key).map(other => `  <link rel="alternate" hreflang="${other.lang.hreflang}" href="${urlOf(other, key)}">`).join('\n');
  const ogDescription = page.ogDescription || page.description;
  // Before the first paint: which installer the buttons name (is-mac, is-linux), or none on a phone or
  // a tablet (is-mobile; an iPad says "Macintosh" but has a touch screen). Without it: Windows.
  return `<!DOCTYPE html>
<html lang="${content.lang.hreflang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}">
${noindex ? '  <meta name="robots" content="noindex">\n' : ''}  <link rel="canonical" href="${urlOf(content, key)}">
${alternates}
  <link rel="alternate" hreflang="x-default" href="${urlOf(all[0], key)}">
  <meta property="og:site_name" content="Aval">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(page.title)}">
  <meta property="og:description" content="${esc(ogDescription)}">
  <meta property="og:url" content="${urlOf(content, key)}">
  <meta property="og:locale" content="${content.lang.og}">
  <meta property="og:image" content="${BASE}${SHARE_IMAGE.file}">
  <meta property="og:image:type" content="${SHARE_IMAGE.type}">
  <meta property="og:image:width" content="${SHARE_IMAGE.width}">
  <meta property="og:image:height" content="${SHARE_IMAGE.height}">
  <meta property="og:image:alt" content="${esc(content.ui.shareAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="${X_HANDLE}">
  <meta name="twitter:title" content="${esc(page.title)}">
  <meta name="twitter:description" content="${esc(ogDescription)}">
  <meta name="twitter:image" content="${BASE}${SHARE_IMAGE.file}">
  <meta name="twitter:image:alt" content="${esc(content.ui.shareAlt)}">
  <meta name="theme-color" content="#0b7a75">
  <meta name="color-scheme" content="light dark">
${iconLinks(up)}
  <script>(function (ua, c) { c.add('js'); if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) c.add('is-mobile'); else if (/Macintosh/.test(ua)) c.add('is-mac'); else if (/Linux/.test(ua)) c.add('is-linux'); })(navigator.userAgent, document.documentElement.classList);</script>
  <link rel="stylesheet" href="${up}style.css">
${extra.map(item => `  ${item}`).join('\n')}
  <script src="${up}assets/site.js" defer></script>${visitCounter(key, up)}
</head>`;
}

function header(all, content, key) {
  const up = upOf(content, key);
  const homeHref = (up + dirOf(content, 'home')) || './';
  const anchor = id => (key === 'home' ? `#${id}` : `${homeHref}#${id}`);
  const ui = content.ui;
  const links = [['uses', ui.navUses], ['features', ui.navFeatures], ['pricing', ui.navPricing], ['faq', ui.navFaq]]
    .map(([id, label]) => `<a href="${anchor(id)}">${esc(label)}</a>`).join('\n        ');
  const languages = versionsOf(all, key).map(other => {
    const current = other === content;
    return `<li><a href="${(up + dirOf(other, key)) || './'}" lang="${other.lang.hreflang}" hreflang="${other.lang.hreflang}"${current ? ' aria-current="true"' : ''}>${esc(other.lang.name)}</a></li>`;
  }).join('');
  const download = `${up}${dirOf(content, 'download')}`;
  return `<body>
  <a class="skip-link" href="#main">${esc(ui.skip)}</a>
  <header class="site-header">
    <div class="container bar">
      <a class="brand" href="${homeHref}">${logo(26)}<span>Aval</span></a>
      <nav class="nav" aria-label="${esc(ui.navLabel)}">
        ${links}
      </nav>
      <details class="lang">
        <summary>${svg(ICONS.globe, 16)}<span class="sr-only">${esc(ui.langMenu)} : </span><span class="lang-name">${esc(content.lang.name)}</span><span class="lang-code" aria-hidden="true">${esc(content.lang.code.slice(0, 2).toUpperCase())}</span></summary>
        <ul>${languages}</ul>
      </details>
      <a class="btn btn-primary btn-small nav-cta" href="${download}">${esc(ui.navDownload)}</a>
      <details class="menu">
        <summary>${svg(ICONS.menu, 20)}<span class="sr-only">${esc(ui.menu)}</span></summary>
        <nav aria-label="${esc(ui.menu)}">
        ${links}
        <a class="menu-download" href="${download}">${esc(ui.navDownload)}</a>
        </nav>
      </details>
    </div>
  </header>`;
}

function footer(all, content, key) {
  const up = upOf(content, key);
  const ui = content.ui;
  const uses = guideKeys(content).map(page => `<li><a href="${up}${dirOf(content, page)}">${esc(pageOf(content, page).cardTitle)}</a></li>`).join('');
  const changelog = `${up}${dirOf(content, 'changelog')}`;
  const languages = versionsOf(all, key).map(other => `<li><a href="${(up + dirOf(other, key)) || './'}" lang="${other.lang.hreflang}" hreflang="${other.lang.hreflang}">${esc(other.lang.name)}</a></li>`).join('');
  const profiles = PROFILES.map(profile => `<a href="${profile.url}" rel="me noopener">${esc(profile.name)}</a>`).join(' · ');
  return `  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <p class="brand">${logo(22)}<span>Aval</span></p>
          <p>${esc(ui.footerPlatforms)}</p>
          <p><a href="${changelog}">${esc(content.download.version)} ${esc(LATEST.version)}</a> · <time datetime="${esc(LATEST.date)}">${esc(longDate(content, LATEST.date))}</time></p>
          <p class="footer-profiles">${profiles}</p>
        </div>
        <nav aria-label="${esc(ui.sitesTitle)}"><ul>${uses}</ul></nav>
        <ul><li><a href="${up}${dirOf(content, 'download')}">${esc(ui.downloadLink)}</a></li><li><a href="${changelog}">${esc(ui.changelog)}</a></li><li><a href="${up}privacy.html">${esc(ui.privacy)}</a></li></ul>
        <ul class="footer-langs">${languages}</ul>
      </div>
      <p class="small">${esc(ui.footerLegal)}</p>
      <p class="small">${esc(ui.trademarks)}</p>
      <p class="small">&copy; ${YEAR} Aval</p>
    </div>
  </footer>
</body>
</html>
`;
}

/**
 * A region of a screenshot (1280 x 800), shown at a readable size: the .crop-<region> rule of
 * style.css says which part. name: 'downloads' or 'channels'. The first one of a page is not lazy.
 */
function crop(content, name, region, up, alt, eager = false) {
  const lang = SHOT_LANG[content.lang.code] || 'en';
  const file = (theme, ext = 'png') => `${up}assets/img/aval-${name}-${lang}-${theme}.${ext}`;
  return `<div class="frame crop crop-${region}">
          <picture>
            <source media="(prefers-color-scheme: dark)" type="image/webp" srcset="${file('dark', 'webp')}">
            <source media="(prefers-color-scheme: dark)" srcset="${file('dark')}">
            <source type="image/webp" srcset="${file('light', 'webp')}">
            <img src="${file('light')}" width="1280" height="800" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">
          </picture>
        </div>`;
}
/** Link to the whole screenshot: a plain link to the image, opened in place when the script runs. */
function fullShot(content, name, up) {
  const lang = SHOT_LANG[content.lang.code] || 'en';
  return `<a class="zoom" href="${up}assets/img/aval-${name}-${lang}-light.png" data-zoom data-close="${esc(content.ui.close)}">${svg(ICONS.expand, 14)}${esc(content.ui.fullShot)}</a>`;
}
/** What the screenshots are: a demonstration made with Aval Pro, in English for the languages the app does not speak. */
const shotNote = (content, name, up) => `<p class="shot-note">${esc(content.ui.demoNote)}${content.ui.shotLang ? ` ${esc(content.ui.shotLang)}` : ''} ${fullShot(content, name, up)}</p>`;

/** One of the three illustrations of the guides and of the home page, with its caption. */
function figure(content, kind, up, eager = false) {
  const ui = content.ui;
  if (kind === 'files') {
    return `<figure class="figure figure-files">
        <div class="collage">
        ${crop(content, 'downloads', 'rows', up, ui.alts.rows, eager)}
        ${crop(content, 'downloads', 'panel', up, ui.alts.panel)}
        </div>
        <figcaption><p>${esc(ui.captions.files)}</p>${shotNote(content, 'downloads', up)}</figcaption>
      </figure>`;
  }
  const name = kind === 'channels' ? 'channels' : 'downloads';
  return `<figure class="figure figure-${kind}">
        ${crop(content, name, kind, up, ui.alts[kind], eager)}
        <figcaption><p>${esc(ui.captions[kind])}</p>${shotNote(content, name, up)}</figcaption>
      </figure>`;
}

const stepItems = (steps, indent = '        ') => steps.map(step => `${indent}<li><strong>${esc(step.t)}</strong><span>${esc(step.d)}</span></li>`).join('\n');
const foldedSteps = (label, steps, id = '', intro = '', after = '') => `<details class="fold"${id ? ` id="${id}"` : ''}>
            <summary>${esc(label)}</summary>${intro ? `
            <p>${esc(intro)}</p>` : ''}
            <ol class="steps">
${stepItems(steps, '              ')}
            </ol>${after ? `
            ${after}` : ''}
          </details>`;
const ticks = (items, indent = '          ') => `<ul class="ticks">
${items.map(item => `${indent}  <li>${esc(item)}</li>`).join('\n')}
${indent}</ul>`;
const trialNote = (content, pricingHref) => `<p class="note trial-note">${esc(content.ui.ctaNote)} <a href="${pricingHref}">${esc(content.ui.trialLink)}</a></p>`;

function faqList(items) {
  return `<div class="faq-list">
${items.map((item, index) => `        <details${index ? '' : ' open'}>
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`).join('\n')}
      </div>`;
}

const faqSchema = items => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
});

/**
 * Comparison table (Free / Aval Pro, Aval / IDM). On a narrow screen each row becomes a block, so the
 * cells carry their column's name (data-label) and the roles keep the table readable by a screen reader.
 */
function compareTable(head, groups, labelledBy, extraClass = '') {
  const row = cells => `            <tr role="row"><th scope="row" role="rowheader">${esc(cells[0])}</th>${cells.slice(1).map((cell, index) => `<td role="cell" data-label="${esc(head[index + 1])}">${esc(cell)}</td>`).join('')}</tr>`;
  return `<table class="compare${extraClass ? ` ${extraClass}` : ''}" role="table" aria-labelledby="${labelledBy}">
          <thead role="rowgroup"><tr role="row">${head.map((cell, index) => (index === 0 ? '<td role="cell"></td>' : `<th scope="col" role="columnheader">${esc(cell)}</th>`)).join('')}</tr></thead>
${groups.map(group => `          <tbody role="rowgroup">
${group.title ? `            <tr role="row" class="group"><th scope="rowgroup" role="rowheader" colspan="${head.length}">${esc(group.title)}</th></tr>\n` : ''}${group.rows.map(row).join('\n')}
          </tbody>`).join('\n')}
        </table>`;
}

/** The installers of a release with their SHA-256; with links, each row is also a direct download. */
function filesTable(content, release, withLinks) {
  const d = content.home.download;
  const page = content.download;
  const label = { windows: d.windowsSub, 'mac-arm64': `${d.mac} · ${d.macArm}`, 'mac-x64': `${d.mac} · ${d.macIntel}`, 'linux-appimage': `${d.linux} · ${d.linuxAppImage}`, 'linux-deb': `${d.linux} · ${d.linuxDeb}` };
  const rows = FILES.filter(file => file.hash(release)).map(file => {
    const hash = file.hash(release);
    const id = `sha-${file.id}`;
    return `          <tr role="row"${withLinks ? ` id="${file.id}"` : ''}>
            <th scope="row" role="rowheader"><span class="file-name">${esc(fileName(file.url))}</span><span class="file-for">${esc(label[file.id])}</span></th>
            <td role="cell" data-label="SHA-256"><span id="${id}">${hashCode(hash)}</span> <button type="button" class="copy" data-copy="${esc(hash)}" data-done="${esc(content.ui.copied)}" data-fail="${esc(content.ui.copyFailed)}" data-select="${id}" hidden>${esc(content.ui.copy)}<span class="sr-only"> SHA-256 · ${esc(fileName(file.url))}</span></button></td>${withLinks ? `
            <td role="cell" class="file-get"><a class="btn btn-secondary btn-small" href="${file.url}"${clicked(file.id)}>${DOWN_ICON}${esc(page.get)}<span class="sr-only"> ${esc(fileName(file.url))}</span></a></td>` : ''}
          </tr>`;
  });
  return `<table class="files" role="table">
          <thead role="rowgroup" class="sr-only"><tr role="row"><th scope="col" role="columnheader">${esc(page.colFile)}</th><th scope="col" role="columnheader">SHA-256</th>${withLinks ? `<th scope="col" role="columnheader">${esc(page.get)}</th>` : ''}</tr></thead>
          <tbody role="rowgroup">
${rows.join('\n')}
          </tbody>
        </table>
        <p class="copy-status sr-only" role="status" aria-live="polite"></p>`;
}

/** The headline, one sentence per line: the second one takes the accent colour. */
const headline = text => text.split(/(?<=[.!?])\s+/).map(sentence => `<span>${esc(sentence)}</span>`).join(' ');

function homePage(all, content) {
  const h = content.home;
  const ui = content.ui;
  const up = upOf(content, 'home');
  const downloadPage = up + dirOf(content, 'download');
  const changelog = up + dirOf(content, 'changelog');
  const guide = key => up + dirOf(content, key);
  const software = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Aval',
    description: h.description,
    url: urlOf(content, 'home'),
    image: `${BASE}${SHARE_IMAGE.file}`,
    sameAs: PROFILES.map(profile => profile.url),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows 10, Windows 11, macOS 12, Linux',
    softwareVersion: LATEST.version,
    downloadUrl: urlOf(content, 'download'),
    releaseNotes: urlOf(content, 'changelog'),
    offers: [
      { '@type': 'Offer', name: h.pricing.free.name, price: '0', priceCurrency: PRICING.currency },
      { '@type': 'Offer', name: `${h.pricing.pro.name}, ${h.pricing.pro.yearTerm}`, price: String(PRICING.year), priceCurrency: PRICING.currency },
      { '@type': 'Offer', name: `${h.pricing.pro.name}, ${h.pricing.pro.lifeTerm}`, price: String(PRICING.life), priceCurrency: PRICING.currency },
    ],
    inLanguage: ['en', 'fr'],
  };
  // The site has one name, "Aval", declared once, on the root page: search engines read it there.
  const website = content === all[0] ? [jsonLd({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE_ID, name: 'Aval', alternateName: 'Aval Downloader', url: BASE, inLanguage: all.map(other => other.lang.hreflang) })] : [];
  const d = h.download;
  const useCard = entry => {
    const item = h.uses[entry.id];
    const sites = entry.id === 'videos' ? `
          <p class="use-sites">${PLATFORM_GUIDES.map(([name, key]) => `<a href="${guide(key)}">${esc(name)}</a>`).join(' ')} <span>${esc(item.more)}</span></p>` : '';
    return `        <article class="use use-${entry.id}">
          <h3>${esc(item.h3)}</h3>
          <p>${esc(item.p)}</p>${sites}
          <a class="more" href="${guide(entry.page)}">${esc(item.link)}<span aria-hidden="true"> →</span></a>
        </article>`;
  };
  const feature = item => `          <li>
            <span class="icon">${svg(ICONS[item.icon], 20)}</span>
            <h4>${esc(item.h3)}${PRO_FEATURES.has(item.icon) ? ` <span class="pro">${esc(ui.proTag)}</span>` : ''}</h4>
            <p>${esc(item.p)}</p>
          </li>`;
  const p = h.pricing;
  // The video: nothing of it is fetched before the visitor asks. The link works alone (it opens the file);
  // with the script it opens the dialog below, and only then is the player given its source.
  const video = h.demo.video;
  const videoSeconds = mp4Seconds(path.join(ROOT, VIDEO.file));
  if (!fs.existsSync(path.join(ROOT, VIDEO.poster))) throw new Error(`${VIDEO.poster} is missing`);
  if (video.steps.length !== VIDEO.chapters.length) throw new Error(`${content.lang.code}: home.demo.video.steps must have ${VIDEO.chapters.length} entries, one per chapter of VIDEO`);
  const videoTitle = video.title.replace('{seconds}', Math.round(videoSeconds));
  const videoDialog = `<dialog class="video-box" id="demo-video" aria-labelledby="demo-video-title">
      <div class="video-head">
        <h2 id="demo-video-title">${esc(videoTitle)}</h2>
        <form method="dialog"><button class="btn btn-small">${esc(ui.close)}</button></form>
      </div>
      <div class="video-slot" data-src="${up}${VIDEO.file}" data-poster="${up}${VIDEO.poster}" data-label="${esc(videoTitle)}"></div>
      <p class="video-fail" role="alert" hidden>${esc(video.fail)} <a href="${up}${VIDEO.file}">${esc(video.failLink)}</a></p>
      <div class="video-about">
        <p class="note">${esc(video.note)}</p>
        <h3>${esc(video.stepsTitle)}</h3>
        <ol class="video-steps">
${video.steps.map((step, index) => `          <li><button type="button" class="seek" data-seek="${VIDEO.chapters[index]}" aria-label="${esc(video.seek.replace('{time}', clock(VIDEO.chapters[index])))}">${clock(VIDEO.chapters[index])}</button><span>${esc(step)}</span></li>`).join('\n')}
        </ol>
      </div>
    </dialog>`;
  // Mentions by others: only the approved ones, and no section at all without any.
  const approved = MENTIONS.filter(mention => mention.approved && mention.url && mention.author);
  const mentions = approved.length ? `
    <aside class="mentions" aria-labelledby="mentions-title">
      <div class="container">
        <h2 id="mentions-title">${esc(h.mentions.h2)}</h2>
        <ul>
${approved.map(mention => `          <li>${esc(h.mentions.item.replace('{source}', mention.source).replace('{author}', mention.author).replace('{date}', longDate(content, mention.date)))} <a href="${esc(mention.url)}" rel="noopener noreferrer">${esc(h.mentions.link)}<span aria-hidden="true"> ↗</span></a></li>`).join('\n')}
        </ul>
      </div>
    </aside>
` : '';
  return `${head(all, content, 'home', h, [jsonLd(software), ...website, jsonLd(faqSchema(h.faq.items))])}
${header(all, content, 'home')}
  <main id="main">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">${esc(h.eyebrow)}</p>
        <h1>${headline(h.h1)}</h1>
        <p class="lead">${esc(h.lead)}</p>
        <p class="pick only-mac">${esc(ui.ctaMac)}</p>
        <p class="pick only-linux">${esc(ui.ctaLinux)}</p>
        <div class="actions">
          <a class="btn btn-primary only-win" href="${downloadPage}#windows">${DOWN_ICON}${esc(ui.cta)}</a>
          <a class="btn btn-primary only-mac" href="${downloadPage}#mac-arm64">${DOWN_ICON}${esc(d.macArm)}</a>
          <a class="btn btn-secondary only-mac" href="${downloadPage}#mac-x64">${esc(d.macIntel)}</a>
          <a class="btn btn-primary only-linux" href="${downloadPage}#linux-appimage">${DOWN_ICON}${esc(d.linuxAppImage)}</a>
          <a class="btn btn-secondary only-linux" href="${downloadPage}#linux-deb">${esc(d.linuxDeb)}</a>
          <a class="btn btn-primary only-mobile" href="#download">${esc(ui.ctaMobile)}</a>
          <a class="btn btn-ghost" href="#features">${esc(h.secondaryCta)}</a>
        </div>
        <p class="note only-mobile">${esc(ui.mobileNote)}</p>
        ${trialNote(content, '#pricing')}
        <p class="note"><a href="#download">${esc(ui.allPlatforms)}</a></p>
      </div>
      <div class="hero-demo demo" role="group" aria-label="${esc(h.demo.label)}">
        <input class="demo-radio" type="radio" name="demo" id="demo-queue" checked>
        <label class="demo-tab" for="demo-queue">${esc(h.demo.queue.tab)}</label>
        <input class="demo-radio" type="radio" name="demo" id="demo-channels">
        <label class="demo-tab" for="demo-channels">${esc(h.demo.channels.tab)}</label>
        <a class="demo-play" href="${up}${VIDEO.file}" type="video/mp4"${content.lang.code === VIDEO.lang ? '' : ` hreflang="${VIDEO.lang}"`} data-video="demo-video"><span class="play-mark">${PLAY_ICON}</span><span>${esc(video.play)}</span> <span class="play-time"><span aria-hidden="true">· </span><time datetime="PT${Math.round(videoSeconds)}S">${clock(videoSeconds)}</time></span><span class="sr-only"> (${esc(video.playHint)})</span></a>
        <div class="demo-stage">
          <figure class="demo-view demo-view-queue" aria-describedby="demo-note-queue">
        ${crop(content, 'downloads', 'hero-queue', up, ui.alts.heroQueue, true)}
          </figure>
          <figure class="demo-view demo-view-channels" aria-describedby="demo-note-channels">
        ${crop(content, 'channels', 'hero-channels', up, ui.alts.heroChannels)}
          </figure>
        </div>
        <div class="demo-notes">
          <div class="demo-note demo-note-queue" id="demo-note-queue"><p>${esc(h.demo.queue.caption)}</p>${shotNote(content, 'downloads', up)}</div>
          <div class="demo-note demo-note-channels" id="demo-note-channels"><p>${esc(h.demo.channels.caption)}</p>${shotNote(content, 'channels', up)}</div>
        </div>
      </div>
    </section>

    <section class="section uses" id="uses" aria-labelledby="uses-title">
      <div class="container">
        <h2 id="uses-title">${esc(h.uses.h2)}</h2>
        <p class="intro">${esc(h.uses.intro)}</p>
        <div class="uses-grid">
${USE_ENTRIES.map(useCard).join('\n')}
        </div>
        <div class="confluence" aria-hidden="true">
          <svg class="streams" viewBox="0 0 1200 96" preserveAspectRatio="none" fill="none"><path class="stream stream-live" d="M200 0C200 50 600 26 600 70"/><path class="stream stream-videos" d="M600 0V70"/><path class="stream stream-files" d="M1000 0C1000 50 600 26 600 70"/><path class="trunk" d="M600 70V94"/></svg>
          <svg class="arrow" width="30" height="16" viewBox="0 0 30 16" fill="none"><path d="M3 2 15 14 27 2"/></svg>
        </div>
        <p class="merge">${esc(h.uses.merge)}</p>
      </div>
    </section>

    <section class="section features" id="features" aria-labelledby="features-title">
      <div class="container">
        <h2 id="features-title">${esc(h.features.h2)}</h2>
        <div class="showcase showcase-watch">
          <div class="showcase-text">
            <p class="tag">${esc(h.features.watch.tag)}</p>
            <h3>${esc(h.features.watch.h3)}</h3>
            <p>${esc(h.features.watch.p)}</p>
            ${ticks(h.features.watch.points, '            ')}
            <a class="more" href="${guide('live')}">${esc(h.features.watch.link)}<span aria-hidden="true"> →</span></a>
          </div>
      ${figure(content, 'channels', up)}
        </div>
        <div class="showcase showcase-files">
          <div class="showcase-text">
            <p class="tag">${esc(h.features.resume.tag)}</p>
            <h3>${esc(h.features.resume.h3)}</h3>
            <p>${esc(h.features.resume.p)}</p>
            ${ticks(h.features.resume.points, '            ')}
          </div>
      ${figure(content, 'files', up)}
        </div>
        <h3 class="list-title">${esc(h.features.moreTitle)}</h3>
        <ul class="feature-list">
${h.features.items.map(feature).join('\n')}
        </ul>
      </div>
    </section>

${mentions}    <section class="section band" id="download" aria-labelledby="download-title">
      <div class="container">
        <h2 id="download-title">${esc(d.h2)}</h2>
        <p class="intro">${esc(d.intro)} <a href="${changelog}#checksum">${esc(d.verify)}</a></p>
        <div class="os-grid">
          <article class="os os-windows">
            <p class="yours only-win">${esc(d.yourSystem)}</p>
            <h3>${esc(d.windows)}</h3>
            <p class="os-sub">${esc(d.windowsSub)}</p>
            <a class="btn btn-primary" href="${downloadPage}#windows">${DOWN_ICON}${esc(d.button)}</a>
            <p class="file-line"><span class="file-name">${esc(fileName(DOWNLOAD))}</span> · ${megabytes(LATEST.size)} ${sizeUnit(content)}</p>
            <p class="small">${esc(d.winTrust)}</p>
            ${foldedSteps(h.smartscreen.h3, h.smartscreen.steps, '', h.smartscreen.p)}
          </article>
          <article class="os os-mac">
            <p class="yours only-mac">${esc(d.yourSystem)}</p>
            <h3>${esc(d.mac)}</h3>
            <p class="os-sub">${esc(d.macSub)}</p>
            <a class="btn btn-primary" href="${downloadPage}#mac-arm64">${DOWN_ICON}${esc(d.macArm)}</a>
            <a class="btn btn-secondary" href="${downloadPage}#mac-x64">${DOWN_ICON}${esc(d.macIntel)}</a>
            <p class="file-line"><span class="file-name">${esc(fileName(MAC.arm64))}</span> · <span class="file-name">${esc(fileName(MAC.x64))}</span></p>
            <p class="small">${esc(d.macTrust)} ${esc(d.macHelp)}</p>
            ${foldedSteps(d.macInstall, content.download.macSteps)}
          </article>
          <article class="os os-linux">
            <p class="yours only-linux">${esc(d.yourSystem)}</p>
            <h3>${esc(d.linux)}</h3>
            <p class="os-sub">${esc(d.linuxSub)}</p>
            <a class="btn btn-primary" href="${downloadPage}#linux-appimage">${DOWN_ICON}${esc(d.linuxAppImage)}</a>
            <a class="btn btn-secondary" href="${downloadPage}#linux-deb">${DOWN_ICON}${esc(d.linuxDeb)}</a>
            <p class="file-line"><span class="file-name">${esc(fileName(LINUX.appimage))}</span> · <span class="file-name">${esc(fileName(LINUX.deb))}</span></p>
            <p class="small">${esc(d.linuxHelp)}</p>
            ${foldedSteps(d.linuxInstall, content.download.linuxSteps)}
          </article>
        </div>
        <p class="note release-line">${esc(content.download.version)} ${esc(LATEST.version)} · <time datetime="${esc(LATEST.date)}">${esc(longDate(content, LATEST.date))}</time> · <a href="${changelog}">${esc(d.notes)}</a></p>

        <aside class="extension" id="extension" aria-labelledby="extension-title">
          <div class="extension-text">
            <p class="tag">${esc(h.extension.badge)}</p>
            <h3 id="extension-title">${esc(h.extension.h3)}</h3>
            <p>${esc(h.extension.p)}</p>
            ${foldedSteps(h.extension.stepsTitle, h.extension.steps, '', h.extension.stepsNote, `<p><a class="btn btn-secondary" href="${EXTENSION}"${clicked('extension')}>${DOWN_ICON}${esc(h.extension.button)}</a></p>`)}
          </div>
          <dl class="browsers">
${h.extension.browsers.map(item => `            ${browserCard(item)}`).join('\n')}
          </dl>
        </aside>
      </div>
    </section>

    <section class="section pricing" id="pricing" aria-labelledby="pricing-title">
      <div class="container">
        <h2 id="pricing-title">${esc(p.h2)}</h2>
        <p class="intro">${esc(p.intro)}</p>
        <div class="plans">
          <div class="trial">
            <p class="plan-when">${esc(p.trial.when)}</p>
            <p class="trial-days">${esc(p.trial.name)}</p>
            <div class="segments" aria-hidden="true">${'<span></span>'.repeat(14)}</div>
            <p>${esc(p.trial.p)}</p>
          </div>
          <article class="plan plan-free">
            <div class="plan-body">
            <p class="plan-when">${esc(p.free.when)}</p>
            <h3>${esc(p.free.name)}</h3>
            <p class="price"><strong>${esc(money(content, 0))}</strong> <span>${esc(p.free.term)}</span></p>
            ${ticks(p.free.points, '            ')}
            </div>
            <div class="plan-action">
              <a class="btn btn-primary only-desktop" href="#download">${esc(p.free.cta)}</a>
              <a class="btn btn-primary only-mobile" href="#download">${esc(ui.ctaMobile)}</a>
              <p class="note">${esc(p.free.ctaNote)}</p>
            </div>
          </article>
          <article class="plan plan-pro">
            <div class="plan-body">
            <p class="plan-when">${esc(p.pro.when)}</p>
            <h3>${esc(p.pro.name)}</h3>
            <p class="price"><strong>${esc(money(content, PRICING.year))}</strong> <span>${esc(p.pro.yearTerm)}</span></p>
            <p class="price"><strong>${esc(money(content, PRICING.life))}</strong> <span>${esc(p.pro.lifeTerm)}</span></p>
            <p class="seats">${esc(p.pro.seats)}</p>
            ${ticks(p.pro.points, '            ')}
            </div>
            <div class="plan-action">
              <a class="btn" href="${up}buy/">${esc(p.pro.cta)}<span aria-hidden="true"> ↗</span></a>
              <p class="note">${esc(p.pro.ctaNote)}</p>
            </div>
          </article>
        </div>
        <div class="explain">
          <h3>${esc(p.explain.h3)}</h3>
          <p>${esc(p.explain.p)}</p>
        </div>
        <h3 class="list-title" id="compare-title">${esc(p.compareTitle)}</h3>
        ${compareTable(p.head, p.groups, 'compare-title', 'compare-pricing')}
        <p class="note">${esc(fill(content, p.note))}</p>
      </div>
    </section>

    <section class="section band" id="faq" aria-labelledby="faq-title">
      <div class="container help">
        <div>
          <h2 id="faq-title">${esc(h.faq.h2)}</h2>
          ${faqList(h.faq.items)}
        </div>
        <nav class="guides" aria-labelledby="guides-title">
          <h3 id="guides-title">${esc(h.faq.guidesTitle)}</h3>
          <ul>
${guideKeys(content).map(key => `            <li><a href="${guide(key)}">${esc(pageOf(content, key).cardTitle)}<span aria-hidden="true"> →</span></a></li>`).join('\n')}
          </ul>
          <p class="small">${esc(ui.footerLegal)}</p>
        </nav>
      </div>
    </section>

    <section class="closing" aria-labelledby="closing-title">
      <div class="container">
        <span class="closing-mark" aria-hidden="true">${logo(56)}</span>
        <h2 id="closing-title">${esc(h.closing.h2)}</h2>
        <p>${esc(h.closing.p)}</p>
        <a class="btn btn-primary" href="${downloadPage}">${DOWN_ICON}${ctaLabel(ui)}</a>
        ${trialNote(content, '#pricing')}
      </div>
    </section>
    ${videoDialog}
  </main>
${footer(all, content, 'home')}`;
}

const breadcrumbSchema = (content, key) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Aval', item: urlOf(content, 'home') },
    { '@type': 'ListItem', position: 2, name: pageOf(content, key).breadcrumb, item: urlOf(content, key) },
  ],
});
const breadcrumbNav = (content, key) => `<nav class="breadcrumb" aria-label="${esc(content.ui.breadcrumbLabel)}">
          <a href="${(upOf(content, key) + dirOf(content, 'home')) || './'}">${esc(content.ui.home)}</a><span aria-hidden="true"> / </span><span aria-current="page">${esc(pageOf(content, key).breadcrumb)}</span>
        </nav>`;
/** Titled blocks of paragraphs and lists, two per row on a wide screen. */
const proseBlocks = (content, up, sections) => sections.map(section => `      <div class="block">
        <h2>${esc(section.h2)}</h2>${section.p.map(text => `
        <p>${rich(content, up, text)}</p>`).join('')}${section.list.length ? `
        <ul class="ticks">
${section.list.map(item => `          <li>${rich(content, up, item)}</li>`).join('\n')}
        </ul>` : ''}
      </div>`).join('\n');

function usePage(all, content, key) {
  const page = content.pages[key];
  const ui = content.ui;
  const up = upOf(content, key);
  const homeHref = (up + dirOf(content, 'home')) || './';
  const others = guideKeys(content).filter(other => other !== key);
  const download = `${up}${dirOf(content, 'download')}`;
  // Twitch and Kick: the video already exists (this page) or the stream has not happened yet (the live guide).
  const next = page.next ? `
    <section class="section container" aria-labelledby="next-title">
      <h2 id="next-title">${esc(page.next.h2)}</h2>
      <div class="fork">
        <div class="fork-item fork-here">
          <h3>${esc(page.next.vod.t)}</h3>
          <p>${esc(page.next.vod.d)}</p>
        </div>
        <div class="fork-item">
          <h3>${esc(page.next.live.t)}</h3>
          <p>${esc(page.next.live.d)}</p>
          <a class="more" href="${up}${dirOf(content, 'live')}">${esc(page.next.link)}<span aria-hidden="true"> →</span></a>
        </div>
      </div>
    </section>
` : '';
  // The IDM page: what the browser extension does, shown in a short clip, with the steps to install it.
  // The player fetches nothing but its poster until the visitor presses play.
  const ext = content.home.extension;
  const browser = page.browser ? `
    <section class="section container">
      <aside class="extension" id="extension" aria-labelledby="extension-title">
        <div class="extension-text">
          <p class="tag">${esc(ext.badge)}</p>
          <h2 id="extension-title" class="h3">${esc(page.browser.h2)}</h2>
          <p>${esc(ext.p)}</p>
          ${foldedSteps(ext.stepsTitle, ext.steps, '', ext.stepsNote, `<p><a class="btn btn-secondary" href="${EXTENSION}"${clicked('extension')}>${DOWN_ICON}${esc(ext.button)}</a></p>`)}
          <p class="small">${esc(page.browser.help)}</p>
        </div>
        <figure class="extension-video">
          <video controls playsinline preload="none" poster="${up}${EXTENSION_VIDEO.poster}" aria-label="${esc(page.browser.label)}"${content.lang.code === EXTENSION_VIDEO.lang ? '' : ` lang="${EXTENSION_VIDEO.lang}"`}>
            <source src="${up}${EXTENSION_VIDEO.file}" type="video/mp4">
          </video>
          <figcaption>${esc(page.browser.caption.replace('{seconds}', Math.round(mp4Seconds(path.join(ROOT, EXTENSION_VIDEO.file)))))}</figcaption>
        </figure>
      </aside>
    </section>
` : '';
  const table = page.table ? `
    <section class="section container" aria-labelledby="table-title">
      <h2 id="table-title">${esc(page.table.caption)}</h2>
      ${compareTable(page.table.head, [{ rows: page.table.rows }], 'table-title')}
      <p class="note">${rich(content, up, page.table.note)}</p>
    </section>
` : '';
  return `${head(all, content, key, page, [jsonLd(breadcrumbSchema(content, key)), jsonLd(faqSchema(page.faq))])}
${header(all, content, key)}
  <main id="main">
    <section class="guide-head container">
      <div class="guide-intro">
        ${breadcrumbNav(content, key)}
        <h1>${esc(page.h1)}</h1>
        <p class="lead">${esc(page.lead)}</p>
        <div class="actions">
          <a class="btn btn-primary" href="${download}">${DOWN_ICON}${ctaLabel(ui)}</a>
        </div>
        ${trialNote(content, `${homeHref}#pricing`)}
      </div>
      <div class="guide-steps">
        <h2 id="steps-title">${esc(page.stepsTitle)}</h2>
        <ol class="steps" aria-labelledby="steps-title">
${stepItems(page.steps, '          ')}
        </ol>
      </div>
    </section>

    <section class="container guide-figure">
      ${figure(content, GUIDE_FIGURE[key], up, true)}
    </section>
${browser}${next}
    <section class="section container prose">
${proseBlocks(content, up, page.sections)}
    </section>

    <section class="section container" aria-labelledby="limits-title">
      <div class="limits">
        <h2 id="limits-title">${esc(page.limits.h2)}</h2>
        <ul>
${page.limits.items.map(item => `          <li>${rich(content, up, item)}</li>`).join('\n')}
        </ul>
      </div>
    </section>
${table}
    <section class="section container" aria-labelledby="faq-title">
      <h2 id="faq-title">${esc(page.faqTitle)}</h2>
      ${faqList(page.faq)}
    </section>

    <section class="section container">
      <div class="cta-band">
        <h2>${esc(page.cta.h2)}</h2>
        <p>${esc(page.cta.p)}</p>
        <a class="btn btn-primary" href="${download}">${DOWN_ICON}${ctaLabel(ui)}</a>
      </div>
      <h2 class="h-small">${esc(ui.moreUses)}</h2>
      <ul class="more-list">
${others.map(other => `        <li><a href="${up}${dirOf(content, other)}">${esc(pageOf(content, other).cardTitle)}<span aria-hidden="true"> →</span></a></li>`).join('\n')}
      </ul>
    </section>
  </main>
${footer(all, content, key)}`;
}

/** Bitrates (Mbit/s) and lengths (hours) of the calculator's static table, and the values its form starts with. */
const SIZE_BITRATES = [3, 4.5, 6, 8, 12];
const SIZE_HOURS = [1, 2, 4, 8, 24];
const SIZE_DEFAULTS = { bitrate: 6, hours: 4, minutes: 0, sessions: 1, margin: 0 };

/**
 * Recording size calculator (languages of content/calculator.json). The form needs a script and only shows
 * with one; the formula and the table are plain HTML, computed here by the same code (assets/calculator.js).
 */
function calculatorPage(all, content) {
  const page = content.calculator;
  const ui = content.ui;
  const up = upOf(content, 'calculator');
  const homeHref = (up + dirOf(content, 'home')) || './';
  const download = `${up}${dirOf(content, 'download')}`;
  const number = value => calculator.show(value, content.lang.hreflang);
  const field = name => {
    const item = page.fields[name];
    const described = [item.hint ? `hint-${name}` : '', `error-${name}`].filter(Boolean).join(' ');
    return `<div class="field field-${name}">
              <label for="size-${name}">${esc(item.label)}</label>
              <span class="entry"><input id="size-${name}" name="${name}" type="text" inputmode="${name === 'minutes' || name === 'sessions' ? 'numeric' : 'decimal'}" autocomplete="off" value="${esc(number(SIZE_DEFAULTS[name]))}" aria-describedby="${described}" data-error="${esc(item.error)}">${item.unit ? `<span class="entry-unit">${esc(item.unit)}</span>` : ''}</span>${item.hint ? `
              <p class="field-hint" id="hint-${name}">${esc(item.hint)}</p>` : ''}
              <p class="field-error" id="error-${name}" hidden></p>
            </div>`;
  };
  const start = calculator.compute(SIZE_DEFAULTS);
  const line = (name, label, value, extra = '') => `<div class="size-line${extra}">
            <dt>${esc(label)}</dt>
            <dd><strong><span id="size-${name}">${esc(number(value))}</span> ${esc(page.unit)}</strong> <span class="size-gib">${esc(page.gib)} <span id="size-${name}-gib">${esc(number(value / calculator.GB_PER_GIB))}</span> ${esc(page.gibUnit)}</span></dd>
          </div>`;
  const rows = SIZE_BITRATES.map(bitrate => `            <tr><th scope="row"><span class="rate">${esc(number(bitrate))} Mbit/s</span>${page.table.names[bitrate] ? ` <span class="rate-name">${esc(page.table.names[bitrate])}</span>` : ''}</th>${SIZE_HOURS.map(hours => `<td>${esc(number(calculator.compute({ bitrate, hours, minutes: 0, sessions: 1, margin: 0 }).raw))}</td>`).join('')}</tr>`);
  return `${head(all, content, 'calculator', page, [jsonLd(breadcrumbSchema(content, 'calculator'))])}
${header(all, content, 'calculator')}
  <main id="main">
    <section class="page-head container">
      ${breadcrumbNav(content, 'calculator')}
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
    </section>

    <section class="container size-tool" aria-label="${esc(page.breadcrumb)}">
      <form id="size-form" class="size-form" novalidate data-no-duration="${esc(page.noDuration)}">
        <h2 class="h3">${esc(page.formTitle)}</h2>
        ${field('bitrate')}
        <fieldset class="size-duration">
          <legend>${esc(page.durationLegend)}</legend>
          ${field('hours')}
          ${field('minutes')}
        </fieldset>
        ${field('sessions')}
        ${field('margin')}
        <p><button type="reset" class="btn btn-secondary btn-small">${esc(page.reset)}</button></p>
      </form>
      <div class="size-result" id="size-result" data-spoken="${esc(page.spoken)}" data-tiny="${esc(page.tiny)}">
        <h2 class="h3">${esc(page.resultTitle)}</h2>
        <dl>
          ${line('raw', page.raw, start.raw)}
          ${line('advised', page.advised, start.advised, ' size-main')}
        </dl>
        <p class="size-waiting" id="size-waiting" hidden>${esc(page.waiting)}</p>
        <p class="small">${esc(page.private)}</p>
        <p class="sr-only" id="size-spoken" role="status" aria-live="polite"></p>
      </div>
    </section>
    <!-- Here and not deferred: the form appears before what follows it is drawn, so nothing moves. -->
    <script src="${up}assets/calculator.js"></script>

    <section class="section container" aria-labelledby="size-table-title">
      <h2 id="size-table-title">${esc(page.table.h2)}</h2>
      <p class="intro">${esc(page.table.intro)}</p>
      <div class="table-scroll" tabindex="0" role="region" aria-labelledby="size-table-title">
        <table class="sizes">
          <thead><tr><th scope="col">${esc(page.table.bitrate)}</th>${SIZE_HOURS.map(hours => `<th scope="col">${esc(page.table.hour.replace('{n}', hours))}</th>`).join('')}</tr></thead>
          <tbody>
${rows.join('\n')}
          </tbody>
        </table>
      </div>
      <p class="note">${rich(content, up, page.table.note)}</p>
    </section>

    <section class="section container" aria-labelledby="formula-title">
      <div class="limits">
        <h2 id="formula-title">${esc(page.formula.h2)}</h2>
${page.formula.p.map(text => `        <p>${esc(text)}</p>`).join('\n')}
        <p>${esc(page.formula.example)}</p>
      </div>
    </section>

    <section class="section container prose">
${proseBlocks(content, up, page.sections)}
    </section>

    <section class="section container">
      <div class="cta-band">
        <h2>${esc(page.cta.h2)}</h2>
        <p>${esc(page.cta.p)} <a href="${homeHref}#pricing">${esc(ui.trialLink)}</a></p>
        <a class="btn btn-primary" href="${download}">${DOWN_ICON}${ctaLabel(ui)}</a>
      </div>
      <h2 class="h-small">${esc(ui.moreUses)}</h2>
      <ul class="more-list">
${PAGE_KEYS.map(other => `        <li><a href="${up}${dirOf(content, other)}">${esc(content.pages[other].cardTitle)}<span aria-hidden="true"> →</span></a></li>`).join('\n')}
      </ul>
    </section>
  </main>
${footer(all, content, 'calculator')}`;
}

/**
 * Download page: says which installer is coming, lists the five of them with their SHA-256 and shows
 * how to install. Not indexed. Without script it is a plain list of direct links.
 */
function downloadPage(all, content) {
  const page = content.download;
  const home = content.home;
  const d = home.download;
  const ui = content.ui;
  const up = upOf(content, 'download');
  const files = Object.fromEntries(FILES.map(file => [file.id, file.url]));
  // What starts by itself, 0.8 s after the page opens, and only on a computer:
  //  - the file named by the fragment (#windows, #mac-arm64, #mac-x64, #linux-appimage, #linux-deb),
  //    which the home page's buttons use: an explicit choice wins over the visitor's system;
  //  - without any fragment, the Windows installer, unless the visitor is on a Mac or on Linux,
  //    where the chip or the package has to be chosen.
  // Nothing starts with another fragment (#extension, #versions...), when coming back to the page with
  // the browser's Back button, or through a language link: the script gives those "#choose-<file>",
  // which keeps the chosen system and leaves the download to a click.
  const start = `<script>(function () {
    var files = ${JSON.stringify(files)};
    var c = document.documentElement.classList, hash = location.hash.slice(1);
    if (c.contains('is-mobile')) return;
    var manual = hash.indexOf('choose') === 0, wanted = manual ? hash.slice(7) : hash;
    if (wanted === 'windows') { c.remove('is-mac'); c.remove('is-linux'); }
    else if (wanted.indexOf('mac') === 0) { c.add('is-mac'); c.remove('is-linux'); }
    else if (wanted.indexOf('linux') === 0) { c.add('is-linux'); c.remove('is-mac'); }
    var os = c.contains('is-mac') ? 'mac' : c.contains('is-linux') ? 'linux' : 'windows';
    var entry = window.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (entry && entry.type === 'back_forward') manual = true;
    var chosen = manual ? null : files[wanted] ? wanted : (!hash && os === 'windows' ? 'windows' : null);
    var timer = null;
    if (chosen) { c.add('dl-start'); timer = setTimeout(function () {
      timer = null;
      // The download that starts by itself is counted like a click on its button.
      if (window.goatcounter && goatcounter.count) goatcounter.count({ path: 'download-' + chosen, title: chosen, event: true });
      location.href = files[chosen];
    }, 800); }
    document.addEventListener('click', function (event) {
      var link = event.target.closest && event.target.closest('a[href]');
      if (!link || !timer) return;
      for (var id in files) if (link.href === files[id]) { clearTimeout(timer); timer = null; }
    });
    window.addEventListener('pagehide', function () { if (timer) { clearTimeout(timer); timer = null; } });
    document.addEventListener('DOMContentLoaded', function () {
      var kept = chosen || (files[wanted] ? wanted : os), name = chosen && files[chosen].slice(files[chosen].lastIndexOf('/') + 1);
      if (chosen) {
        [].forEach.call(document.querySelectorAll('.dl-file'), function (node) { node.textContent = name; });
        var again = document.getElementById('dl-manual');
        again.href = files[chosen];
        if (again.dataset.goatcounterClick) { again.dataset.goatcounterClick = 'download-' + chosen; again.dataset.goatcounterTitle = chosen; }
      }
      var row = document.getElementById(files[wanted] ? wanted : chosen || '');
      if (row) row.classList.add('is-chosen');
      var steps = document.getElementById('install-' + os);
      if (steps) steps.open = true;
      [].forEach.call(document.querySelectorAll('a[hreflang]'), function (link) { link.hash = 'choose-' + kept; });
    });
  })();</script>`;
  const lead = esc(page.lead).replace('{file}', `<strong class="dl-file">${esc(fileName(DOWNLOAD))}</strong>`);
  const shareUrl = `${urlOf(content, 'home')}#download`;
  return `${head(all, content, 'download', page, [start], true)}
${header(all, content, 'download')}
  <main id="main">
    <section class="page-head download-head container">
      <h1><span class="when-start">${esc(page.h1)}</span><span class="when-idle only-win">${esc(page.chooseH1)}</span><span class="when-idle only-mac">${esc(page.macH1)}</span><span class="when-idle only-linux">${esc(page.linuxH1)}</span><span class="only-mobile">${esc(page.mobileH1)}</span></h1>
      <p class="lead when-start">${lead}</p>
      <p class="lead when-idle only-win">${esc(page.chooseLead)}</p>
      <p class="lead when-idle only-mac">${esc(page.macLead)}</p>
      <p class="lead when-idle only-linux">${esc(page.linuxLead)}</p>
      <p class="lead only-mobile">${esc(page.mobile)}</p>
      <div class="actions when-start">
        <a class="btn btn-secondary" id="dl-manual" href="${DOWNLOAD}"${clicked('windows')}>${DOWN_ICON}${esc(page.manual)}</a>
      </div>
      <div class="actions when-idle only-win">
        <a class="btn btn-primary" href="${DOWNLOAD}"${clicked('windows')}>${DOWN_ICON}${esc(d.button)}</a>
      </div>
      <div class="actions when-idle only-mac">
        <a class="btn btn-primary" href="${MAC.arm64}"${clicked('mac-arm64')}>${DOWN_ICON}${esc(d.macArm)}</a>
        <a class="btn btn-secondary" href="${MAC.x64}"${clicked('mac-x64')}>${DOWN_ICON}${esc(d.macIntel)}</a>
      </div>
      <div class="actions when-idle only-linux">
        <a class="btn btn-primary" href="${LINUX.appimage}"${clicked('linux-appimage')}>${DOWN_ICON}${esc(d.linuxAppImage)}</a>
        <a class="btn btn-secondary" href="${LINUX.deb}"${clicked('linux-deb')}>${DOWN_ICON}${esc(d.linuxDeb)}</a>
      </div>
      <div class="actions only-mobile">
        <a class="btn btn-primary" href="#versions">${esc(ui.ctaMobile)}</a>
        <button type="button" class="btn btn-secondary copy" data-copy="${esc(shareUrl)}" data-done="${esc(ui.copied)}" data-fail="${esc(ui.copyFailed)}" data-select="share-url" hidden>${esc(page.copyLink)}</button>
      </div>
      <p class="note only-mobile"><span class="share-url" id="share-url">${esc(shareUrl)}</span></p>
      <p class="note when-idle only-mac">${esc(d.macHelp)}</p>
      <p class="note when-idle only-linux">${esc(d.linuxHelp)}</p>
      <p class="note">${esc(page.version)} ${esc(LATEST.version)} · <time datetime="${esc(LATEST.date)}">${esc(longDate(content, LATEST.date))}</time><span class="only-win"> · ${esc(fileName(DOWNLOAD))}, ${megabytes(LATEST.size)} ${sizeUnit(content)}</span> · <a href="${up}${dirOf(content, 'changelog')}">${esc(d.notes)}</a></p>
      <p class="note only-win">${esc(page.trust)} <a href="#versions">${esc(page.checksumLink)}</a></p>
      <p class="note"><a href="#versions">${esc(page.other)}</a></p>
      <p class="copy-status sr-only" role="status" aria-live="polite"></p>
    </section>

    <section class="section container" id="versions" aria-labelledby="versions-title">
      <h2 id="versions-title">${esc(page.allTitle)}</h2>
      <p class="intro">${esc(fill(content, page.allIntro))}</p>
      ${filesTable(content, LATEST, true)}
      <ul class="check-how small">
        <li>${esc(content.changelog.checkHow)}</li>
        <li>${esc(content.changelog.checkHowMac)}</li>
        <li>${esc(content.changelog.checkHowLinux)}</li>
      </ul>
    </section>

    <section class="section container" aria-labelledby="steps-title">
      <h2 id="steps-title">${esc(page.stepsTitle)}</h2>
      <div class="install">
        ${foldedSteps(d.windows, page.steps, 'install-windows')}
        ${foldedSteps(d.mac, page.macSteps, 'install-mac')}
        ${foldedSteps(d.linux, page.linuxSteps, 'install-linux')}
      </div>
    </section>

    <section class="section container">
      <aside class="extension" id="extension" aria-labelledby="extension-title">
        <div class="extension-text">
          <p class="tag">${esc(home.extension.badge)}</p>
          <h2 id="extension-title" class="h3">${esc(home.extension.h3)}</h2>
          <p>${esc(home.extension.p)}</p>
          ${foldedSteps(home.extension.stepsTitle, home.extension.steps, '', home.extension.stepsNote, `<p><a class="btn btn-secondary" href="${EXTENSION}"${clicked('extension')}>${DOWN_ICON}${esc(home.extension.button)}</a></p>`)}
        </div>
        <dl class="browsers">
${home.extension.browsers.map(item => `          ${browserCard(item)}`).join('\n')}
        </dl>
      </aside>
      <p class="note">${esc(ui.footerLegal)}</p>
    </section>
  </main>
${footer(all, content, 'download')}`;
}

/** Minimal Markdown for the changelog: ### headings, "- " lists, paragraphs, **bold**, `code`. */
function markdown(text) {
  const inline = line => esc(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  let list = false;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (/^- /.test(line)) {
      if (!list) { out.push('<ul class="ticks">'); list = true; }
      out.push(`<li>${inline(line.slice(2))}</li>`);
      continue;
    }
    if (list) { out.push('</ul>'); list = false; }
    if (!line.trim() || line === '---') continue;
    if (/^### /.test(line)) out.push(`<h3>${inline(line.slice(4))}</h3>`);
    else out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('\n          ');
}

/** Release notes of one version in English or French, from content/changelog.md. */
function notesOf(version, french) {
  const text = fs.readFileSync(path.join(ROOT, 'content', 'changelog.md'), 'utf8').replace(/\r\n/g, '\n');
  const title = `## ${version}${french ? ' (français)' : ''}\n`;
  const start = text.indexOf(title);
  if (start < 0) return null;
  const rest = text.slice(start + title.length);
  const end = rest.search(/^## /m);
  return (end < 0 ? rest : rest.slice(0, end)).trim();
}

const CHANGELOG_VERSIONS = 10;

/** "What's new" page: the latest versions, with the checksums of the current installers. */
function changelogPage(all, content) {
  const page = content.changelog;
  const french = content.lang.code === 'fr';
  const notesLang = french ? 'fr' : 'en';
  const up = upOf(content, 'changelog');
  const versions = RELEASES_DATA.slice(0, CHANGELOG_VERSIONS)
    .map(release => ({ ...release, notes: notesOf(release.version, french) || notesOf(release.version, false) }))
    .filter(release => release.notes);
  const anchor = version => `v${version.replace(/\./g, '-')}`;
  return `${head(all, content, 'changelog', page, [])}
${header(all, content, 'changelog')}
  <main id="main">
    <section class="page-head container">
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
    </section>

    <section class="container">
      <div class="checksum" id="checksum">
        <p class="tag">${esc(page.latest)}</p>
        <h2 class="h3">${esc(content.download.version)} ${esc(LATEST.version)} <time class="date" datetime="${esc(LATEST.date)}">${esc(longDate(content, LATEST.date))}</time></h2>
        <p>${esc(page.filesIntro)}</p>
        ${filesTable(content, LATEST, false)}
        <ul class="check-how small">
          <li>${esc(page.checkHow)}</li>
          <li>${esc(page.checkHowMac)}</li>
          <li>${esc(page.checkHowLinux)}</li>
        </ul>
        <p class="callout-action"><a class="btn btn-primary" href="${up}${dirOf(content, 'download')}">${DOWN_ICON}${ctaLabel(content.ui)}</a></p>
      </div>
    </section>

    <section class="section container changelog">
      <nav class="versions" aria-label="${esc(page.versions)}">
        <h2 class="h-small">${esc(page.versions)}</h2>
        <ol>
${versions.map(release => `          <li><a href="#${anchor(release.version)}">${esc(release.version)}</a></li>`).join('\n')}
        </ol>
      </nav>
      <div class="notes-col"${notesLang !== content.lang.hreflang ? ` lang="${notesLang}"` : ''}>
${page.notesLanguage ? `        <p class="note" lang="${content.lang.hreflang}">${esc(page.notesLanguage)}</p>\n` : ''}${versions.map(release => `        <article class="block" id="${anchor(release.version)}">
          <h2>${esc(release.version)} <time class="date" datetime="${esc(release.date)}" lang="${content.lang.hreflang}">${esc(longDate(content, release.date))}</time></h2>
          <div class="notes">
          ${markdown(release.notes)}
          </div>
        </article>`).join('\n')}
      </div>
    </section>
  </main>
${footer(all, content, 'changelog')}`;
}

/** 404 page served by GitHub Pages for any missing address: absolute links only. */
function notFoundPage(all) {
  const content = all[0];
  const items = all.map(other => `<li lang="${other.lang.hreflang}"><a href="${urlOf(other, 'home')}">${esc(other.notFound.home)} · ${esc(other.lang.name)}</a></li>`).join('\n          ');
  return `<!DOCTYPE html>
<html lang="${content.lang.hreflang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(content.notFound.title)}</title>
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#0b7a75">
  <meta name="color-scheme" content="light dark">
${iconLinks(BASE)}
  <link rel="stylesheet" href="${BASE}style.css">
</head>
<body>
  <header class="site-header">
    <div class="container bar">
      <a class="brand" href="${BASE}">${logo(26)}<span>Aval</span></a>
    </div>
  </header>
  <main id="main" class="container notfound">
    <h1>${esc(content.notFound.h1)}</h1>
${all.slice(0, 2).map(other => `    <p lang="${other.lang.hreflang}">${esc(other.notFound.p)}</p>`).join('\n')}
    <ul class="more-list">
          ${items}
    </ul>
  </main>
</body>
</html>
`;
}

function sitemap(all) {
  const entries = [];
  for (const key of ['home', ...PAGE_KEYS, ...PARTIAL_KEYS, 'changelog']) {
    const versions = versionsOf(all, key);
    for (const content of versions) {
      entries.push(`  <url>
    <loc>${urlOf(content, key)}</loc>
${versions.map(other => `    <xhtml:link rel="alternate" hreflang="${other.lang.hreflang}" href="${urlOf(other, key)}"/>`).join('\n')}
    <xhtml:link rel="alternate" hreflang="x-default" href="${urlOf(all[0], key)}"/>
  </url>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;
}

function build() {
  const all = loadContent();
  const written = [];
  const write = (relative, text) => {
    const file = path.join(ROOT, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    written.push(relative);
  };
  for (const content of all) {
    const polish = content.lang.code === 'fr' ? frenchSpaces : html => html;
    write(`${dirOf(content, 'home')}index.html`, polish(homePage(all, content)));
    for (const key of PAGE_KEYS) write(`${dirOf(content, key)}index.html`, polish(usePage(all, content, key)));
    if (hasPage(content, 'calculator')) write(`${dirOf(content, 'calculator')}index.html`, polish(calculatorPage(all, content)));
    write(`${dirOf(content, 'download')}index.html`, polish(downloadPage(all, content)));
    write(`${dirOf(content, 'changelog')}index.html`, polish(changelogPage(all, content)));
  }
  write('404.html', notFoundPage(all));
  write('sitemap.xml', sitemap(all));
  return written;
}

module.exports = { build, VISITS, isVisitCounter, loadContent, dirOf, urlOf, hasPage, versionsOf, ORDER, PAGE_KEYS, EXTRA_KEYS, PARTIAL_KEYS, PRICING, LIMITS, rich, BASE, DOWNLOAD, MAC, LINUX, EXTENSION, FILES };

if (require.main === module) {
  const written = build();
  console.log(`${written.length} files written`);
}
