// Checks the content files and the built pages. Run after: node build.js
// Exits with code 1 and one line per problem.
'use strict';
const fs = require('fs');
const path = require('path');
const { VISITS, isVisitCounter, loadContent, dirOf, urlOf, hasPage, versionsOf, ORDER, PAGE_KEYS, EXTRA_KEYS, PARTIAL_KEYS, LIMITS, BASE, build } = require('./build.js');
const audit = require('./seo-audit.js');

const ROOT = __dirname;
const problems = [];
const fail = message => problems.push(message);

const all = loadContent();
const reference = all[0];

// 1. Every language has the same structure as the first one.
function compare(a, b, where, code) {
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return fail(`${code}: ${where} should be a list of ${a.length} items`);
    a.forEach((item, index) => compare(item, b[index], `${where}[${index}]`, code));
  } else if (a && typeof a === 'object') {
    if (!b || typeof b !== 'object') return fail(`${code}: ${where} is missing`);
    const keysA = Object.keys(a).join(',');
    const keysB = Object.keys(b).join(',');
    if (keysA !== keysB) fail(`${code}: ${where} has keys [${keysB}], expected [${keysA}]`);
    for (const key of Object.keys(a)) compare(a[key], b[key], `${where}.${key}`, code);
  } else {
    if (typeof b !== 'string') return fail(`${code}: ${where} should be a text`);
    if (!b.trim() && a.trim()) fail(`${code}: ${where} is empty`);
    if (where.endsWith('.icon') && a !== b) fail(`${code}: ${where} must stay "${a}"`);
  }
}

// The same figures in every language: a price, a limit or a delay changed in one of them only is a mistake.
// Two texts differ on purpose: the screenshots were taken separately, and the live guide's size paragraph is older in German, Spanish and Portuguese (it also gives the size per hour).
const OWN_FIGURES = ['content.ui.alts.panel', 'content.pages.live.sections[5].p[0]'];
const figures = text => [...new Set(text.replace(/\]\([^)]*\)/g, ']').replace(/(\d)[.,\u00a0\u202f ](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d) ?h ?(\d\d)(?!\d)/g, '$1:$2').match(/\d+(?:[.:]\d+)*/g) || [])].sort().join(' ');
function compareFigures(a, b, where, code) {
  if (a && typeof a === 'object') { for (const key of Object.keys(a)) if (b) compareFigures(a[key], b[key], Array.isArray(a) ? `${where}[${key}]` : `${where}.${key}`, code); return; }
  if (typeof a !== 'string' || typeof b !== 'string' || OWN_FIGURES.includes(where)) return;
  if (figures(a) !== figures(b)) fail(`${code}: ${where} gives the figures [${figures(b)}], ${ORDER[0]} gives [${figures(a)}]`);
}

// What each version allows, text by text and in this order: the comparison above would not see two figures swapped everywhere.
const { free, pro } = LIMITS;
const PLAN_TEXTS = {
  'home.pricing.free.points.0': [free.height],
  'home.pricing.free.points.1': [free.downloads],
  'home.pricing.free.points.2': [free.channels, free.lives],
  'home.pricing.pro.points.1': [pro.downloads],
  'home.pricing.pro.points.2': [pro.channels, pro.lives],
  'home.pricing.groups.0.rows.0.1': [free.height],
  'home.pricing.groups.0.rows.1.1': [free.downloads],
  'home.pricing.groups.0.rows.1.2': [pro.downloads],
  'home.pricing.groups.0.rows.2.1': [free.lives],
  'home.pricing.groups.0.rows.2.2': [pro.lives],
  'home.pricing.groups.0.rows.3.1': [free.channels],
  'home.pricing.groups.0.rows.3.2': [pro.channels],
  'home.pricing.explain.p': [pro.channels, pro.lives],
  'pages.live.sections.2.p.0': [pro.channels, pro.lives],
  'pages.live.sections.2.p.1': [pro.downloadsByDefault, pro.downloads],
  'pages.live.faq.1.a': [pro.lives, pro.downloadsByDefault, pro.downloads],
  'pages.kick.limits.items.1': [pro.channels, pro.lives],
  'pages.kick.faq.1.a': [pro.channels, pro.lives],
};
for (const content of all) for (const [where, expected] of Object.entries(PLAN_TEXTS)) {
  const text = where.split('.').reduce((value, key) => (value || {})[key], content);
  const found = (String(text).match(/\d+/g) || []).map(Number);
  if (found.join() !== expected.join()) fail(`${content.lang.code}: ${where} must give [${expected}] in this order (LIMITS in build.js), gives [${found}]`);
}

all.forEach((content, index) => {
  const code = ORDER[index];
  if (content.lang.code !== code) fail(`${code}: lang.code is "${content.lang.code}"`);
  compare(reference, content, 'content', code);
  compareFigures(reference, content, 'content', code);

  // 2. Titles and descriptions fit what a search result shows.
  const pages = [['home', content.home], ...PAGE_KEYS.map(key => [key, content.pages[key]]), ...[...EXTRA_KEYS, ...PARTIAL_KEYS.filter(key => hasPage(content, key))].map(key => [key, content[key]])];
  const titles = new Set();
  for (const [key, page] of pages) {
    const title = [...page.title].length;
    const description = [...page.description].length;
    if (title > 60) fail(`${code}: ${key}.title is ${title} characters (60 at most)`);
    if (description < 120 || description > 160) fail(`${code}: ${key}.description is ${description} characters (120 to 160)`);
    if (titles.has(page.title)) fail(`${code}: ${key}.title is used twice`);
    titles.add(page.title);
  }
  const slugs = [...PAGE_KEYS.map(key => content.pages[key].slug), ...[...EXTRA_KEYS, ...PARTIAL_KEYS.filter(key => hasPage(content, key))].map(key => content[key].slug)];
  if (new Set(slugs).size !== slugs.length) fail(`${code}: two pages share a slug`);
  for (const slug of slugs) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`${code}: slug "${slug}" must be lowercase words joined by hyphens`);
  if (JSON.stringify(content.pages.idm.table.head.slice(1)) !== JSON.stringify(['Aval', 'Internet Download Manager'])) fail(`${code}: the comparison table header changed`);
});

// The pages written in some languages only have the same structure in each of them.
for (const key of PARTIAL_KEYS) {
  const [first, ...others] = versionsOf(all, key);
  for (const other of others) {
    compare(first[key], other[key], key, other.lang.code);
    compareFigures(first[key], other[key], key, other.lang.code);
  }
}

// 3. The pages on disk are the ones the content produces, and their links resolve.
// Compared without the line endings: Git may have turned them into Windows ones, which changes no page.
const readPage = file => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const before = new Map();
const files = [];
for (const content of all) for (const key of ['home', ...PAGE_KEYS, ...EXTRA_KEYS, ...PARTIAL_KEYS]) if (hasPage(content, key)) files.push([content, key, `${dirOf(content, key)}index.html`]);
for (const [, , file] of files) before.set(file, fs.existsSync(path.join(ROOT, file)) ? readPage(file) : null);
// The sitemap and the error page come from the same build: an old copy on disk is a fault too.
const alsoBuilt = ['sitemap.xml', '404.html'].map(file => [file, fs.existsSync(path.join(ROOT, file)) ? readPage(file) : null]);
build();
for (const [file, was] of alsoBuilt) if (was !== readPage(file)) fail(`${file}: was not up to date (rebuilt now, commit the result)`);

for (const [content, key, file] of files) {
  const html = readPage(file);
  if (before.get(file) !== html) fail(`${file}: was not up to date (rebuilt now, commit the result)`);
  const count = pattern => (html.match(pattern) || []).length;
  if (count(/<h1[ >]/g) !== 1) fail(`${file}: needs exactly one h1`);
  if (!html.includes(`<html lang="${content.lang.hreflang}">`)) fail(`${file}: wrong lang attribute`);
  if (!html.includes(`<link rel="canonical" href="${urlOf(content, key)}">`)) fail(`${file}: wrong canonical link`);
  if (count(/rel="alternate" hreflang=/g) !== versionsOf(all, key).length + 1) fail(`${file}: needs ${versionsOf(all, key).length + 1} hreflang links`);
  if (/Live_and_VOD|undefined|\[object Object\]/.test(html)) fail(`${file}: contains a leftover ("Live_and_VOD", "undefined" or "[object Object]")`);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  if (new Set(ids).size !== ids.length) fail(`${file}: an id is used twice`);

  // Local links and images exist; anchors point to an id of the target page.
  for (const match of html.matchAll(/ (?:href|src|srcset)="([^"]+)"/g)) {
    const target = match[1];
    if (/^https?:\/\/(www\.)?github\.com\//.test(target) && !/\/releases\/latest\/download\/[\w.-]+$/.test(target)) fail(`${file}: links to GitHub (${target}); only installer downloads may`);
    if (/^(https?:|mailto:)/.test(target)) {
      if (target.startsWith(BASE) && !/assets\//.test(target)) {
        const local = path.join(ROOT, target.slice(BASE.length), 'index.html');
        if (!fs.existsSync(local)) fail(`${file}: ${target} has no page`);
      }
      continue;
    }
    const [relative, anchor] = target.split('#');
    const resolved = path.join(ROOT, path.dirname(file), relative);
    const onDisk = relative === '' ? path.join(ROOT, file) : (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory() ? path.join(resolved, 'index.html') : resolved);
    if (!fs.existsSync(onDisk)) { fail(`${file}: ${target} does not exist`); continue; }
    if (anchor && !fs.readFileSync(onDisk, 'utf8').includes(` id="${anchor}"`)) fail(`${file}: ${target} points to a missing id`);
  }
}

const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const indexed = files.filter(([, key]) => key !== 'download');
if ((sitemap.match(/<loc>/g) || []).length !== indexed.length) fail('sitemap.xml: one entry per indexed page expected');
for (const [content] of files.filter(([, key]) => key === 'download')) if (sitemap.includes(urlOf(content, 'download'))) fail('sitemap.xml: the download pages are not indexed');
if (!fs.existsSync(path.join(ROOT, '404.html'))) fail('404.html is missing');
// The private download counter must stay out of search engines.
if (!/<meta name="robots" content="noindex, nofollow">/.test(fs.readFileSync(path.join(ROOT, 'stats.html'), 'utf8'))) fail('stats.html: must not be indexed');
// Every offer of the site, and the app's "Buy Aval Pro" button, open buy/: it sends to the one shop page and to nothing else.
const SHOP = 'https://gumroad.com/l/vlgzrh';
const buyPage = fs.readFileSync(path.join(ROOT, 'buy/index.html'), 'utf8');
const shopLinks = buyPage.match(/https?:\/\/[^"'\s<)]+/g) || [];
if (shopLinks.length < 3 || shopLinks.some(link => link !== SHOP)) fail(`buy/index.html: the redirection, the script and the link must all be ${SHOP}`);
if (!/<meta name="robots" content="noindex">/.test(buyPage)) fail('buy/index.html: must not be indexed');
if (sitemap.includes('stats.html')) fail('sitemap.xml: stats.html is private');
for (const extra of ['privacy.html', '404.html']) if (/github\.com\/brahman1\/DownloaderWebSite\/(issues|tree|blob)/.test(fs.readFileSync(path.join(ROOT, extra), 'utf8'))) fail(`${extra}: links to the GitHub repository`);

// 4. What search engines and link previews read: the sitemap, the icons, the data blocks, the share tags.
const indexedUrls = indexed.map(([content, key]) => urlOf(content, key));
const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]);
if (new Set(locs).size !== locs.length) fail('sitemap.xml: an address is listed twice');
for (const loc of locs) {
  if (!indexedUrls.includes(loc)) fail(`sitemap.xml: ${loc} is not the address of an indexed page`);
  if (/[?#&]|index\.html/.test(loc)) fail(`sitemap.xml: ${loc} must be the plain final address`);
}
for (const block of sitemap.split('<url>').slice(1)) {
  const loc = (/<loc>([^<]*)<\/loc>/.exec(block) || [])[1];
  const links = [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map(match => match[2]);
  const [, key] = indexed.find(([content, page]) => urlOf(content, page) === loc) || [];
  const expected = key ? versionsOf(all, key).length + 1 : 0;
  if (key && links.length !== expected) fail(`sitemap.xml: ${loc} needs ${expected} language links`);
  if (!links.includes(loc)) fail(`sitemap.xml: ${loc} does not list itself among its languages`);
  for (const link of links) if (!locs.includes(link)) fail(`sitemap.xml: ${loc} points to ${link}, which is not listed`);
}
if (/<(lastmod|priority|changefreq)>/.test(sitemap)) fail('sitemap.xml: no date, priority or frequency unless a real source gives them');
const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
if ((robots.match(/^Sitemap:/gim) || []).length !== 1 || !robots.includes(`Sitemap: ${BASE}sitemap.xml`)) fail('robots.txt: one "Sitemap:" line, to the sitemap of the site');
if (/^Disallow:\s*\S/im.test(robots)) fail('robots.txt: nothing may be closed to robots (they must read the noindex of a page to obey it)');

// The icons are what their names say: read the files, not their extensions.
const bytes = file => (fs.existsSync(path.join(ROOT, file)) ? fs.readFileSync(path.join(ROOT, file)) : null);
const ico = bytes('favicon.ico');
if (!ico || ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1) fail('favicon.ico: missing, or not an ICO file');
else {
  const sizes = [...Array(ico.readUInt16LE(4))].map((_, index) => ico[6 + 16 * index]).join(',');
  if (sizes !== '16,32,48') fail(`favicon.ico: holds the sizes ${sizes}, expected 16,32,48`);
}
for (const [file, width, height] of [['assets/favicon-96.png', 96, 96], ['assets/apple-touch-icon.png', 180, 180], ['assets/icon-192.png', 192, 192], ['assets/og.png', 1200, 630]]) {
  const png = bytes(file);
  if (!png || png.toString('latin1', 1, 4) !== 'PNG') { fail(`${file}: missing, or not a PNG file`); continue; }
  if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) fail(`${file}: is ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, expected ${width}x${height}`);
}
const svgIcon = bytes('assets/favicon.svg');
if (!svgIcon || /https?:\/\/(?!www\.w3\.org\/)/.test(svgIcon.toString('utf8'))) fail('assets/favicon.svg: missing, or it loads something from another site');

let websites = 0;
for (const [content, key, file] of files) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const up = '../'.repeat(file.split('/').length - 1);
  for (const icon of ['favicon.ico', 'assets/favicon.svg', 'assets/favicon-96.png', 'assets/icon-192.png', 'assets/apple-touch-icon.png']) if (!html.includes(` href="${up}${icon}"`)) fail(`${file}: no link to ${icon}`);
  // Only the download pages stay out of search engines.
  if (/<meta name="robots"[^>]*noindex/.test(html) !== (key === 'download')) fail(`${file}: ${key === 'download' ? 'must be' : 'must not be'} noindex`);
  for (const name of ['og:title', 'og:description', 'og:url', 'og:type', 'og:site_name', 'og:locale', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt']) if (!new RegExp(`<meta property="${name}" content="[^"]+">`).test(html)) fail(`${file}: ${name} is missing`);
  for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) if (!new RegExp(`<meta name="${name}" content="[^"]+">`).test(html)) fail(`${file}: ${name} is missing`);
  if (!html.includes(`<meta property="og:url" content="${urlOf(content, key)}">`)) fail(`${file}: og:url is not the address of the page`);
  for (const name of ['og:image', 'twitter:image']) if (!new RegExp(`"${name}" content="${BASE}assets/og\\.png"`).test(html)) fail(`${file}: ${name} must be the full address of assets/og.png`);
  // Every data block is valid JSON; the site itself is described once, on the root page.
  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(match[1]); } catch (error) { fail(`${file}: a data block is not valid JSON`); continue; }
    if (data['@context'] !== 'https://schema.org' || !data['@type']) fail(`${file}: a data block has no type`);
    if (data['@type'] === 'WebSite') {
      websites += 1;
      if (file !== 'index.html' || data.name !== 'Aval' || data.url !== BASE || data['@id'] !== `${BASE}#website`) fail(`${file}: the site is named once, "Aval", on the root page`);
    }
    if (data['@type'] === 'SoftwareApplication' && /"(aggregateRating|review)"/.test(match[1])) fail(`${file}: no rating or review without real ones`);
  }
}
if (websites !== 1) fail(`the site must be described once (WebSite), found ${websites}`);
for (const extra of ['privacy.html', '404.html']) if (!/rel="icon" href="[^"]*favicon\.ico"/.test(fs.readFileSync(path.join(ROOT, extra), 'utf8'))) fail(`${extra}: no link to favicon.ico`);
// An IndexNow key file holds its own name and nothing else.
for (const name of fs.readdirSync(ROOT)) if (/^[0-9a-f]{32}\.txt$/.test(name) && fs.readFileSync(path.join(ROOT, name), 'utf8') !== name.slice(0, 32)) fail(`${name}: must contain its own name without ".txt", and nothing else`);

// The visit counter: only the script and the hash chosen in build.js, only on the pages that say so.
const visitsCode = VISITS.code;
if (visitsCode && !/^[a-z0-9][a-z0-9-]*$/.test(visitsCode)) fail('build.js: VISITS.code is the name before ".goatcounter.com", nothing else');
const counted = html => (html.match(/<script[^>]*data-goatcounter=[^>]*>/g) || []);
for (const [, key, file] of files) {
  const scripts = counted(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  const expected = visitsCode && !VISITS.skip.includes(key) ? 1 : 0;
  if (scripts.length !== expected) fail(`${file}: ${scripts.length} visit counter(s), expected ${expected}`);
  for (const script of scripts) if (!script.includes(`"https://${visitsCode}.goatcounter.com/count"`) || !script.includes(` src="${'../'.repeat(file.split('/').length - 1)}${VISITS.script}"`)) fail(`${file}: the visit counter is not the one of build.js`);
}
if (!isVisitCounter(fs.readFileSync(path.join(ROOT, VISITS.script), 'utf8'))) fail(`${VISITS.script}: is not the script GoatCounter published`);
const statsPage = fs.readFileSync(path.join(ROOT, 'stats.html'), 'utf8');
if (!statsPage.includes(`const VISITS_CODE = '${visitsCode}';`)) fail('stats.html: VISITS_CODE must be the name set in build.js');
if (/access-token/.test(statsPage)) fail('stats.html: this page is public, an access token would open the visits to everyone');
if (/['"`=][a-z0-9]{32,}\b/i.test(statsPage)) fail('stats.html: this page is public, the key that reads the visits must stay in the browser');
if (!statsPage.includes(`connect-src 'self' https://api.github.com https://${visitsCode}.goatcounter.com;`)) fail('stats.html: may only talk to GitHub and to the visit counter');
for (const extra of ['privacy.html', 'stats.html', '404.html', 'buy/index.html']) if (counted(fs.readFileSync(path.join(ROOT, extra), 'utf8')).length) fail(`${extra}: must not have the visit counter`);
// A counter that the site does not mention would break its word.
if (visitsCode) {
  if ((fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8').match(/>GoatCounter<\/a>/g) || []).length !== 2) fail('privacy.html: must describe the visit counter in both languages');
  for (const [index, content] of all.entries()) if (!content.home.faq.items.some(item => item.a.includes('GoatCounter'))) fail(`${ORDER[index]}: the FAQ must mention the visit counter`);
}

// 5. The built site read as a whole, the way a search engine does: titles, languages, links, data blocks, sitemap.
for (const problem of audit.problems(ROOT)) fail(problem);

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`OK: ${all.length} languages, ${files.length} pages`);
