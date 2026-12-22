// Builds the static site from content/<lang>.json: per language a home page, the use-case
// pages, a download page and a "what's new" page, with their SEO tags, the links between
// languages and the sitemap; plus a 404 page.
// content/changelog.md is a copy of the app's CHANGELOG.md, content/releases.json lists the
// published versions (the first one is the latest, with the SHA-256 of its installer).
// Run: node build.js   (then: node check.js)
// The generated .html files are committed: GitHub Pages serves the repository as it is.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const BASE = 'https://avaldownloader.com/';
const RELEASES = 'https://github.com/brahman1/DownloaderWebSite/releases/latest';
const DOWNLOAD = `${RELEASES}/download/Aval_Setup.exe`;
/** Manual install of the browser extension, until it is listed on the stores. */
const EXTENSION = `${RELEASES}/download/Aval_Extension.zip`;
/** Mac disk images, signed and notarized; the app's updater looks for these exact names. */
const MAC = { arm64: `${RELEASES}/download/Aval_macOS_arm64.dmg`, x64: `${RELEASES}/download/Aval_macOS_x64.dmg` };
/** Linux packages (64-bit): the AppImage for every distribution, the .deb for Debian and Ubuntu. */
const LINUX = { appimage: `${RELEASES}/download/Aval_Linux_x86_64.AppImage`, deb: `${RELEASES}/download/Aval_Linux_amd64.deb` };
/** First language is the default one, served at the root. */
const ORDER = ['en', 'fr', 'de', 'es', 'pt-br'];
const PAGE_KEYS = ['twitch', 'live', 'idm', 'youtube', 'kick', 'social'];
/** Pages that are not use-case pages; download is not indexed (it starts the download). */
const EXTRA_KEYS = ['download', 'changelog'];
/** Use-case page of each home "platforms" chip, in the same order (null: no page). */
const CHIP_PAGES = ['twitch', 'youtube', 'kick', 'social', 'social', 'social', 'social', 'social', null];
const RELEASES_DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'releases.json'), 'utf8'));
const LATEST = RELEASES_DATA[0];
/** The app speaks English and French: other languages show the English screenshots. */
const SHOT_LANG = { fr: 'fr' };
const YEAR = 2026;

const LOGO_PATH = 'M5 3.5c0 7 7 6 7 12.5M12 3.5V16M19 3.5c0 7-7 6-7 12.5M7.5 15.5 12 20.5l4.5-5';
const ICONS = {
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M3 9h12"/>',
  live: '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/>',
  watch: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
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
};

const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svg = (inner, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const logo = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${LOGO_PATH}"/></svg>`;
/** The download button's label: Windows by default, Mac on a Mac, Linux on Linux (is-mac / is-linux classes). */
const DOWN_ICON = svg('<path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14"/>', 18);
const ctaLabel = ui => `<span class="only-win">${esc(ui.cta)}</span><span class="only-mac">${esc(ui.ctaMac)}</span><span class="only-linux">${esc(ui.ctaLinux)}</span>`;
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

function loadContent() {
  return ORDER.map(code => JSON.parse(fs.readFileSync(path.join(ROOT, 'content', `${code}.json`), 'utf8')));
}

/** Folder of a page, relative to the site root ('' for the English home page). */
function dirOf(content, key) {
  const prefix = content.lang.code === ORDER[0] ? '' : `${content.lang.code}/`;
  if (key === 'home') return prefix;
  return `${prefix}${(content.pages[key] || content[key]).slug}/`;
}
const urlOf = (content, key) => BASE + dirOf(content, key);

function head(all, content, key, page, extra, noindex = false) {
  const dir = dirOf(content, key);
  const up = '../'.repeat(dir.split('/').length - 1);
  const alternates = all.map(other => `  <link rel="alternate" hreflang="${other.lang.hreflang}" href="${urlOf(other, key)}">`).join('\n');
  const ogDescription = page.ogDescription || page.description;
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
  <meta property="og:image" content="${BASE}assets/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0b7a75">
  <meta name="color-scheme" content="light dark">
  <link rel="icon" type="image/svg+xml" href="${up}assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="192x192" href="${up}assets/icon-192.png">
  <link rel="apple-touch-icon" href="${up}assets/icon-192.png">
  <script>(function (ua, d) { if (/Macintosh/.test(ua) && !(navigator.maxTouchPoints > 1)) d.classList.add('is-mac'); else if (/Linux/.test(ua) && !/Android/.test(ua)) d.classList.add('is-linux'); })(navigator.userAgent, document.documentElement);</script>
  <link rel="stylesheet" href="${up}style.css">
${extra.map(item => `  ${item}`).join('\n')}
</head>`;
}

function header(all, content, key) {
  const dir = dirOf(content, key);
  const up = '../'.repeat(dir.split('/').length - 1);
  const home = up + dirOf(content, 'home');
  const homeHref = home || './';
  const anchor = id => (key === 'home' ? `#${id}` : `${homeHref}#${id}`);
  const ui = content.ui;
  const languages = all.map(other => {
    const current = other === content;
    return `<li><a href="${(up + dirOf(other, key)) || './'}" lang="${other.lang.hreflang}" hreflang="${other.lang.hreflang}"${current ? ' aria-current="true"' : ''}>${esc(other.lang.name)}</a></li>`;
  }).join('');
  return `<body>
  <a class="skip-link" href="#main">${esc(ui.skip)}</a>
  <header class="site-header">
    <div class="container bar">
      <a class="brand" href="${homeHref}">${logo(26)}<span>Aval</span></a>
      <nav aria-label="${esc(ui.navLabel)}">
        <a href="${anchor('uses')}">${esc(ui.navUses)}</a>
        <a href="${anchor('features')}">${esc(ui.navFeatures)}</a>
        <a href="${anchor('pricing')}">${esc(ui.navPricing)}</a>
        <a href="${anchor('faq')}">${esc(ui.navFaq)}</a>
      </nav>
      <details class="lang">
        <summary aria-label="${esc(ui.langMenu)}">${svg('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>', 16)}<span>${esc(content.lang.name)}</span></summary>
        <ul>${languages}</ul>
      </details>
      <a class="btn btn-primary btn-small" href="${up}${dirOf(content, 'download')}">${esc(ui.navDownload)}</a>
    </div>
  </header>`;
}

function footer(all, content, key) {
  const dir = dirOf(content, key);
  const up = '../'.repeat(dir.split('/').length - 1);
  const ui = content.ui;
  const uses = PAGE_KEYS.map(page => `<li><a href="${up}${dirOf(content, page)}">${esc(content.pages[page].cardTitle)}</a></li>`).join('');
  const product = [['download', ui.downloadLink], ['changelog', ui.changelog]].map(([page, label]) => `<li><a href="${up}${dirOf(content, page)}">${esc(label)}</a></li>`).join('');
  const languages = all.map(other => `<li><a href="${(up + dirOf(other, key)) || './'}" lang="${other.lang.hreflang}" hreflang="${other.lang.hreflang}">${esc(other.lang.name)}</a></li>`).join('');
  return `  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <p class="brand">${logo(22)}<span>Aval</span></p>
          <p>${esc(ui.footerPlatforms)}</p>
        </div>
        <nav aria-label="${esc(ui.sitesTitle)}"><ul>${uses}</ul></nav>
        <ul>${product}<li><a href="${up}privacy.html">${esc(ui.privacy)}</a></li></ul>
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

function shot(content, name, up, alt, eager) {
  const lang = SHOT_LANG[content.lang.code] || 'en';
  const file = (theme, ext = 'png') => `${up}assets/img/aval-${name}-${lang}-${theme}.${ext}`;
  return `<picture class="shot">
        <source media="(prefers-color-scheme: dark)" type="image/webp" srcset="${file('dark', 'webp')}">
        <source media="(prefers-color-scheme: dark)" srcset="${file('dark')}">
        <source type="image/webp" srcset="${file('light', 'webp')}">
        <img src="${file('light')}" width="1280" height="800" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">
      </picture>`;
}

function faqBlock(title, intro, items, id) {
  return `    <section class="section container" ${id ? `id="${id}" ` : ''}aria-labelledby="faq-title">
      <h2 id="faq-title">${esc(title)}</h2>
${intro ? `      <p class="intro">${esc(intro)}</p>\n` : ''}      <div class="faq-list">
${items.map(item => `        <details>
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`).join('\n')}
      </div>
    </section>`;
}

const faqSchema = items => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
});

const FEATURES_SHOWN = 6;
const featureCard = item => `        <article class="card card-feature">
          <span class="icon">${svg(ICONS[item.icon])}</span>
          <h3>${esc(item.h3)}</h3>
          <p>${esc(item.p)}</p>
        </article>`;

const foldedSteps = (label, steps) => `<details class="steps-fold">
            <summary>${esc(label)}</summary>
            <ol class="steps">
${steps.map(step => `              <li><strong>${esc(step.t)}</strong><span>${esc(step.d)}</span></li>`).join('\n')}
            </ol>
          </details>`;

function homePage(all, content) {
  const h = content.home;
  const ui = content.ui;
  const up = '../'.repeat(dirOf(content, 'home').split('/').length - 1);
  const software = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Aval',
    description: h.description,
    url: urlOf(content, 'home'),
    image: `${BASE}assets/og.png`,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows 10, Windows 11, macOS 12, Linux',
    softwareVersion: LATEST.version,
    fileSize: `${Math.round(LATEST.size / 1048576)} MB`,
    downloadUrl: urlOf(content, 'download'),
    releaseNotes: urlOf(content, 'changelog'),
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    inLanguage: ['en', 'fr'],
  };
  const website = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Aval', url: BASE, inLanguage: content.lang.hreflang };
  const downloadPage = up + dirOf(content, 'download');
  return `${head(all, content, 'home', h, [jsonLd(software), jsonLd(website), jsonLd(faqSchema(h.faq.items))])}
${header(all, content, 'home')}
  <main id="main">
    <section class="hero container">
      <p class="badge">${esc(h.badge)}</p>
      <h1>${esc(h.h1)}</h1>
      <p class="lead">${esc(h.lead)}</p>
      <div class="actions">
        <a class="btn btn-primary only-win" href="${downloadPage}#windows">${DOWN_ICON}${esc(ui.cta)}</a>
        <a class="btn btn-secondary only-win" href="#features">${esc(h.secondaryCta)}</a>
        <a class="btn btn-primary only-mac" href="${downloadPage}#mac-arm64">${DOWN_ICON}${esc(h.download.macArm)}</a>
        <a class="btn btn-secondary only-mac" href="${downloadPage}#mac-x64">${esc(h.download.macIntel)}</a>
        <a class="btn btn-primary only-linux" href="${downloadPage}#linux-appimage">${DOWN_ICON}${esc(h.download.linuxAppImage)}</a>
        <a class="btn btn-secondary only-linux" href="${downloadPage}#linux-deb">${esc(h.download.linuxDeb)}</a>
      </div>
      <p class="note">${esc(ui.ctaNote)}</p>
      <p class="note"><a href="#download">${esc(ui.allPlatforms)}</a> · ${esc(content.download.version)} ${esc(LATEST.version)}<span class="only-win"> · ${esc(content.download.size)} ${Math.round(LATEST.size / 1048576)} MB · <a href="${up}${dirOf(content, 'changelog')}#checksum">SHA-256</a></span> · <a href="${up}${dirOf(content, 'changelog')}">${esc(ui.changelog)}</a></p>
      ${shot(content, 'downloads', up, ui.shotDownloadsAlt, true)}
      <ul class="chips" aria-label="${esc(h.platformsLabel)}">
${h.platforms.map((name, index) => (CHIP_PAGES[index]
    ? `        <li><a href="${up}${dirOf(content, CHIP_PAGES[index])}">${esc(name)}</a></li>`
    : `        <li>${esc(name)}</li>`)).join('\n')}
      </ul>
    </section>

    <section class="section container" aria-labelledby="engines-title">
      <h2 id="engines-title">${esc(h.engines.h2)}</h2>
      <p class="intro">${esc(h.engines.intro)}</p>
      <div class="grid grid-3">
${h.engines.items.map(item => `        <div class="card">
          <p class="tag">${esc(item.tag)}</p>
          <h3>${esc(item.h3)}</h3>
          <p>${esc(item.p)}</p>
        </div>`).join('\n')}
      </div>
    </section>

    <section class="section container" id="download" aria-labelledby="download-title">
      <h2 id="download-title">${esc(h.download.h2)}</h2>
      <p class="intro">${esc(h.download.intro)}</p>
      <div class="grid grid-3">
        <div class="card card-os">
          <h3>${esc(h.download.windows)}</h3>
          <p>${esc(h.download.windowsSub)}</p>
          <a class="btn btn-primary" href="${downloadPage}#windows">${esc(h.download.button)}</a>
        </div>
        <div class="card card-os">
          <h3>${esc(h.download.mac)}</h3>
          <p>${esc(h.download.macSub)}</p>
          <a class="btn btn-primary" href="${downloadPage}#mac-arm64">${esc(h.download.macArm)}</a>
          <a class="btn btn-secondary" href="${downloadPage}#mac-x64">${esc(h.download.macIntel)}</a>
          <p class="small">${esc(h.download.macHelp)}</p>
        </div>
        <div class="card card-os">
          <h3>${esc(h.download.linux)}</h3>
          <p>${esc(h.download.linuxSub)}</p>
          <a class="btn btn-primary" href="${downloadPage}#linux-appimage">${esc(h.download.linuxAppImage)}</a>
          <a class="btn btn-secondary" href="${downloadPage}#linux-deb">${esc(h.download.linuxDeb)}</a>
          <p class="small">${esc(h.download.linuxHelp)}</p>
        </div>
      </div>
      <p class="note"><a href="${up}${dirOf(content, 'changelog')}">${esc(h.download.notes)}</a> · ${esc(content.download.version)} ${esc(LATEST.version)}</p>

      <div class="grid grid-2 install-help">
        <aside class="card only-win" aria-labelledby="smartscreen-title">
          <p class="tag">${esc(h.smartscreen.badge)}</p>
          <h3 id="smartscreen-title">${esc(h.smartscreen.h3)}</h3>
          <p>${esc(h.smartscreen.p)}</p>
          ${foldedSteps(ui.showSteps, h.smartscreen.steps)}
        </aside>
        <aside class="card only-mac" aria-labelledby="mac-install-title">
          <p class="tag">${esc(h.download.mac)}</p>
          <h3 id="mac-install-title">${esc(content.download.stepsTitle)}</h3>
          <p>${esc(h.extension.safari)}</p>
          ${foldedSteps(ui.showSteps, content.download.macSteps)}
        </aside>
        <aside class="card only-linux" aria-labelledby="linux-install-title">
          <p class="tag">${esc(h.download.linux)}</p>
          <h3 id="linux-install-title">${esc(content.download.stepsTitle)}</h3>
          <p>${esc(h.download.linuxHelp)}</p>
          ${foldedSteps(ui.showSteps, content.download.linuxSteps)}
        </aside>
        <aside class="card" id="extension" aria-labelledby="extension-title">
          <p class="tag">${esc(h.extension.badge)}</p>
          <h3 id="extension-title">${esc(h.extension.h3)}</h3>
          <p>${esc(h.extension.p)}</p>
          <p><a class="btn btn-secondary" href="${EXTENSION}">${esc(h.extension.button)}</a></p>
          ${foldedSteps(ui.showSteps, h.extension.steps)}
        </aside>
      </div>
    </section>

    <section class="section container" id="uses" aria-labelledby="uses-title">
      <h2 id="uses-title">${esc(h.audiences.h2)}</h2>
      <p class="intro">${esc(h.audiences.intro)}</p>
      <div class="grid grid-3">
${h.audiences.items.map((item, index) => `        <article class="card card-use">
          <h3>${esc(item.h3)}</h3>
          <p>${esc(item.p)}</p>
          <ul class="ticks">
${item.points.map(point => `            <li>${esc(point)}</li>`).join('\n')}
          </ul>
          <a class="more" href="${up}${dirOf(content, PAGE_KEYS[index])}">${esc(content.pages[PAGE_KEYS[index]].cardTitle)}<span aria-hidden="true"> →</span></a>
        </article>`).join('\n')}
      </div>
    </section>

    <section class="section container" id="features" aria-labelledby="features-title">
      <h2 id="features-title">${esc(h.features.h2)}</h2>
      <p class="intro">${esc(h.features.intro)}</p>
      <div class="grid grid-3">
${h.features.items.slice(0, FEATURES_SHOWN).map(featureCard).join('\n')}
      </div>
      <details class="more-features">
        <summary>${esc(ui.moreFeatures)}</summary>
        <div class="grid grid-3">
${h.features.items.slice(FEATURES_SHOWN).map(featureCard).join('\n')}
        </div>
      </details>
    </section>

    <section class="section container" id="pricing" aria-labelledby="pricing-title">
      <h2 id="pricing-title">${esc(h.pricing.h2)}</h2>
      <p class="intro">${esc(h.pricing.intro)}</p>
      <div class="table-wrap" tabindex="0" role="region" aria-labelledby="pricing-title">
        <table class="pricing">
          <thead><tr>${h.pricing.head.map((cell, index) => (index === 0 ? '<td></td>' : `<th scope="col">${esc(cell)}</th>`)).join('')}</tr></thead>
          <tbody>
${h.pricing.rows.map(row => `            <tr><th scope="row">${esc(row[0])}</th><td>${esc(row[1])}</td><td>${esc(row[2])}</td></tr>`).join('\n')}
          </tbody>
        </table>
      </div>
      <p class="note">${esc(h.pricing.note)}</p>
    </section>


${faqBlock(h.faq.h2, h.faq.intro, h.faq.items, 'faq')}
  </main>
${footer(all, content, 'home')}`;
}

function usePage(all, content, key) {
  const page = content.pages[key];
  const ui = content.ui;
  const up = '../'.repeat(dirOf(content, key).split('/').length - 1);
  const homeHref = up + dirOf(content, 'home') || './';
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Aval', item: urlOf(content, 'home') },
      { '@type': 'ListItem', position: 2, name: page.breadcrumb, item: urlOf(content, key) },
    ],
  };
  const others = PAGE_KEYS.filter(other => other !== key);
  const table = page.table ? `
    <section class="section container" aria-labelledby="table-title">
      <h2 id="table-title">${esc(page.table.caption)}</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-labelledby="table-title">
        <table>
          <thead><tr>${page.table.head.map((cell, index) => (index === 0 ? '<td></td>' : `<th scope="col">${esc(cell)}</th>`)).join('')}</tr></thead>
          <tbody>
${page.table.rows.map(row => `            <tr><th scope="row">${esc(row[0])}</th><td>${esc(row[1])}</td><td>${esc(row[2])}</td></tr>`).join('\n')}
          </tbody>
        </table>
      </div>
      <p class="note">${esc(page.table.note)}</p>
    </section>
` : '';
  return `${head(all, content, key, page, [jsonLd(breadcrumb), jsonLd(faqSchema(page.faq))])}
${header(all, content, key)}
  <main id="main">
    <section class="hero hero-page container">
      <nav class="breadcrumb" aria-label="${esc(ui.breadcrumbLabel)}">
        <a href="${homeHref}">${esc(ui.home)}</a><span aria-hidden="true"> / </span><span aria-current="page">${esc(page.breadcrumb)}</span>
      </nav>
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
      <div class="actions">
        <a class="btn btn-primary" href="${up}${dirOf(content, 'download')}">${svg('<path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14"/>', 18)}${ctaLabel(ui)}</a>
      </div>
      <p class="note">${esc(ui.ctaNote)}</p>
      ${shot(content, key === 'live' ? 'channels' : 'downloads', up, key === 'live' ? ui.shotChannelsAlt : ui.shotDownloadsAlt, true)}
    </section>

    <section class="section container" aria-labelledby="steps-title">
      <h2 id="steps-title">${esc(page.stepsTitle)}</h2>
      <ol class="steps steps-row">
${page.steps.map(step => `        <li><strong>${esc(step.t)}</strong><span>${esc(step.d)}</span></li>`).join('\n')}
      </ol>
    </section>

    <section class="section container prose">
${page.sections.map(section => `      <div class="block">
        <h2>${esc(section.h2)}</h2>
${section.p.map(text => `        <p>${esc(text)}</p>`).join('\n')}${section.list.length ? `
        <ul class="ticks">
${section.list.map(text => `          <li>${esc(text)}</li>`).join('\n')}
        </ul>` : ''}
      </div>`).join('\n')}
    </section>
${table}
${faqBlock(page.faqTitle, '', page.faq, '')}

    <section class="section container">
      <div class="cta-band">
        <h2>${esc(page.cta.h2)}</h2>
        <p>${esc(page.cta.p)}</p>
        <a class="btn btn-primary" href="${up}${dirOf(content, 'download')}">${ctaLabel(ui)}</a>
      </div>
      <h2 class="h-small">${esc(ui.moreUses)}</h2>
      <ul class="more-list">
${others.map(other => `        <li><a href="${up}${dirOf(content, other)}">${esc(content.pages[other].cardTitle)}<span aria-hidden="true"> →</span></a></li>`).join('\n')}
      </ul>
    </section>
  </main>
${footer(all, content, key)}`;
}

/** Download page: starts the installer download and shows how to install it. Not indexed. */
function downloadPage(all, content) {
  const page = content.download;
  const home = content.home;
  const ui = content.ui;
  const up = '../'.repeat(dirOf(content, 'download').split('/').length - 1);
  const sizeMb = Math.round(LATEST.size / 1048576);
  const down = svg('<path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14"/>', 18);
  // On a phone nothing starts (a useless 180 MB file). #windows, #mac-* and #linux-* come from
  // the home page's buttons; without one, the visitor's system decides, and a Mac chooses its chip,
  // a Linux computer its package.
  const start = `<script>(function () {
    var files = ${JSON.stringify({ windows: DOWNLOAD, 'mac-arm64': MAC.arm64, 'mac-x64': MAC.x64, 'linux-appimage': LINUX.appimage, 'linux-deb': LINUX.deb })};
    var d = document.documentElement, ua = navigator.userAgent, wanted = location.hash.slice(1);
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) { d.classList.add('is-mobile'); return; }
    if (wanted === 'windows') { d.classList.remove('is-mac'); d.classList.remove('is-linux'); }
    else if (wanted.indexOf('mac') === 0) { d.classList.add('is-mac'); d.classList.remove('is-linux'); }
    else if (wanted.indexOf('linux') === 0) { d.classList.add('is-linux'); d.classList.remove('is-mac'); }
    var file = files[wanted] || (d.classList.contains('is-mac') || d.classList.contains('is-linux') ? null : files.windows);
    if (file) setTimeout(function () { location.href = file; }, 800);
  })();</script>`;
  const steps = list => list.map(step => `        <li><strong>${esc(step.t)}</strong><span>${esc(step.d)}</span></li>`).join('\n');
  return `${head(all, content, 'download', page, [start], true)}
${header(all, content, 'download')}
  <main id="main">
    <section class="hero hero-page container">
      <h1><span class="only-win">${esc(page.h1)}</span><span class="only-mac">${esc(page.macH1)}</span><span class="only-linux">${esc(page.linuxH1)}</span></h1>
      <p class="lead only-win">${esc(page.lead)}</p>
      <p class="lead only-mac">${esc(page.macLead)}</p>
      <p class="lead only-linux">${esc(page.linuxLead)}</p>
      <p class="lead mobile-only">${esc(page.mobile)}</p>
      <div class="actions only-win">
        <a class="btn btn-primary" id="windows" href="${DOWNLOAD}">${down}${esc(page.manual)}</a>
      </div>
      <div class="actions only-mac">
        <a class="btn btn-primary" id="mac-arm64" href="${MAC.arm64}">${down}${esc(home.download.macArm)}</a>
        <a class="btn btn-secondary" id="mac-x64" href="${MAC.x64}">${esc(home.download.macIntel)}</a>
      </div>
      <div class="actions only-linux">
        <a class="btn btn-primary" id="linux-appimage" href="${LINUX.appimage}">${down}${esc(home.download.linuxAppImage)}</a>
        <a class="btn btn-secondary" id="linux-deb" href="${LINUX.deb}">${esc(home.download.linuxDeb)}</a>
      </div>
      <p class="note only-mac">${esc(home.download.macHelp)}</p>
      <p class="note only-linux">${esc(home.download.linuxHelp)}</p>
      <p class="note">${esc(page.version)} ${esc(LATEST.version)} · <span class="only-win">${esc(page.size)} ${sizeMb} MB · Windows 10 / 11 (64-bit)</span><span class="only-mac">${esc(home.download.macSub)}</span><span class="only-linux">${esc(home.download.linuxSub)}</span> · <a href="${up}${dirOf(content, 'changelog')}">${esc(home.download.notes)}</a></p>
      <p class="note only-win">${esc(page.trust)} <a href="${up}${dirOf(content, 'changelog')}#checksum">${esc(page.checksumLink)}</a></p>
    </section>

    <section class="section container" aria-labelledby="steps-title">
      <h2 id="steps-title">${esc(page.stepsTitle)}</h2>
      <ol class="steps steps-row only-win">
${steps(page.steps)}
      </ol>
      <ol class="steps steps-row only-mac">
${steps(page.macSteps)}
      </ol>
      <ol class="steps steps-row only-linux">
${steps(page.linuxSteps)}
      </ol>
    </section>

    <section class="section container">
      <aside class="callout" id="extension" aria-labelledby="extension-title">
        <p class="tag">${esc(home.extension.badge)}</p>
        <h2 id="extension-title" class="h3">${esc(home.extension.h3)}</h2>
        <p>${esc(home.extension.p)}</p>
        <p class="only-mac"><strong>${esc(home.extension.safari)}</strong></p>
        <p class="callout-action"><a class="btn btn-secondary" href="${EXTENSION}">${esc(home.extension.button)}</a></p>
        <ol class="steps">
${home.extension.steps.map(step => `          <li><strong>${esc(step.t)}</strong><span>${esc(step.d)}</span></li>`).join('\n')}
        </ol>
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

/** "What's new" page: the latest versions, with the checksum of the current installer. */
function changelogPage(all, content) {
  const page = content.changelog;
  const french = content.lang.code === 'fr';
  const notesLang = french ? 'fr' : 'en';
  const dateFormat = new Intl.DateTimeFormat(content.lang.hreflang, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const versions = RELEASES_DATA.slice(0, CHANGELOG_VERSIONS)
    .map(release => ({ ...release, notes: notesOf(release.version, french) || notesOf(release.version, false) }))
    .filter(release => release.notes);
  return `${head(all, content, 'changelog', page, [])}
${header(all, content, 'changelog')}
  <main id="main">
    <section class="hero hero-page container">
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
      <div class="callout checksum" id="checksum">
        <p class="tag">${esc(page.latest)} · ${esc(LATEST.version)}</p>
        <p><strong>${esc(page.checksum)}</strong></p>
        <p><code class="hash">${esc(LATEST.sha256)}</code></p>
        <p class="small">${esc(page.checkHow)}</p>
${LATEST.mac ? `        <p><strong>${esc(page.checksumMac)}</strong></p>
${Object.entries(LATEST.mac).map(([arch, hash]) => `        <p class="small">Aval_macOS_${esc(arch)}.dmg</p>
        <p><code class="hash">${esc(hash)}</code></p>`).join('\n')}
        <p class="small">${esc(page.checkHowMac)}</p>
` : ''}${LATEST.linux ? `        <p><strong>${esc(page.checksumLinux)}</strong></p>
${Object.entries(LATEST.linux).map(([file, hash]) => `        <p class="small">${esc(file)}</p>
        <p><code class="hash">${esc(hash)}</code></p>`).join('\n')}
        <p class="small">${esc(page.checkHowLinux)}</p>
` : ''}
        <p class="callout-action"><a class="btn btn-primary" href="${'../'.repeat(dirOf(content, 'changelog').split('/').length - 1)}${dirOf(content, 'download')}">${ctaLabel(content.ui)}</a></p>
      </div>
    </section>

    <section class="section container prose changelog"${notesLang !== content.lang.hreflang ? ` lang="${notesLang}"` : ''}>
${page.notesLanguage ? `      <p class="note" lang="${content.lang.hreflang}">${esc(page.notesLanguage)}</p>\n` : ''}${versions.map(release => `      <article class="block" id="v${release.version.replace(/\./g, '-')}">
        <h2>${esc(release.version)} <span class="date">${esc(dateFormat.format(new Date(`${release.date}T00:00:00Z`)))}</span></h2>
        <div class="notes">
          ${markdown(release.notes)}
        </div>
      </article>`).join('\n')}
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
  <link rel="icon" type="image/svg+xml" href="${BASE}assets/favicon.svg">
  <link rel="stylesheet" href="${BASE}style.css">
</head>
<body>
  <main id="main" class="container notfound">
    <p class="brand">${logo(26)}<span>Aval</span></p>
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
  for (const key of ['home', ...PAGE_KEYS, 'changelog']) {
    for (const content of all) {
      entries.push(`  <url>
    <loc>${urlOf(content, key)}</loc>
${all.map(other => `    <xhtml:link rel="alternate" hreflang="${other.lang.hreflang}" href="${urlOf(other, key)}"/>`).join('\n')}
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
    write(`${dirOf(content, 'home')}index.html`, homePage(all, content));
    for (const key of PAGE_KEYS) write(`${dirOf(content, key)}index.html`, usePage(all, content, key));
    write(`${dirOf(content, 'download')}index.html`, downloadPage(all, content));
    write(`${dirOf(content, 'changelog')}index.html`, changelogPage(all, content));
  }
  write('404.html', notFoundPage(all));
  write('sitemap.xml', sitemap(all));
  return written;
}

module.exports = { build, loadContent, dirOf, urlOf, ORDER, PAGE_KEYS, EXTRA_KEYS, BASE, DOWNLOAD, MAC };

if (require.main === module) {
  const written = build();
  console.log(`${written.length} files written`);
}
