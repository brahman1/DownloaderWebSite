// Reads the built pages the way a robot does: metadata, languages, links, data blocks, sitemap.
// It knows nothing of build.js: what it reports is what is really in the .html files.
//   node seo-audit.js                      problems of the site in this folder (exit code 1 if any)
//   node seo-audit.js --csv <file>         also writes one line per page (keep it outside this folder:
//                                          everything here is published)
//   node seo-audit.js --root <folder>      another copy of the site, to compare before and after
// check.js runs it too: "node build.js && node check.js" is the one command before a release.
'use strict';
const fs = require('fs');
const path = require('path');
const { isVisitCounter } = require('./build.js');

const BASE = 'https://avaldownloader.com/';
/** Pages that are reached by the app, by a robot or by a shop link, and that no page of the site has to link to. */
const UTILITY = new Set(['404.html', 'stats.html', 'buy/index.html']);
/** The only page whose script asks another site for something: the owner's private counters, read from GitHub. */
const ASKS_ELSEWHERE = new Set(['stats.html']);
const REQUEST = /\b(fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|new\s+Image\b)/;
/** Indexable on purpose, but not a page to push in search results: linked from every footer. */
const OUT_OF_SITEMAP = new Set(['privacy.html']);
/** Folders that are not pages of the site. */
const SKIP = new Set(['.git', '.claude', '.github', 'node_modules', 'downloads', 'content', 'assets']);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', copy: '©', '#39': "'" };
const decode = text => text.replace(/&(amp|lt|gt|quot|nbsp|copy|#39);/g, (_, name) => ENTITIES[name]);
const squeeze = text => decode(text).replace(/\s+/g, ' ').trim();

/** Cuts a page into tags and texts. Scripts and styles are kept as one text, never read as tags. */
function* tokens(html) {
  const pattern = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][a-z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/gi;
  let at = 0;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    if (match.index > at) yield { text: html.slice(at, match.index) };
    at = pattern.lastIndex;
    if (!match[2]) continue;
    const name = match[2].toLowerCase();
    const attrs = {};
    for (const attr of match[3].matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[attr[1].toLowerCase()] = decode(attr[2] ?? attr[3] ?? attr[4] ?? '');
    yield { name, close: match[1] === '/', attrs };
    if (match[1] !== '/' && (name === 'script' || name === 'style')) {
      const end = html.toLowerCase().indexOf(`</${name}`, at);
      if (end > at) { yield { text: html.slice(at, end), raw: true }; pattern.lastIndex = end; at = end; }
    }
  }
}

function readPage(root, file) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const page = { file, bytes: Buffer.byteLength(html), url: BASE + file.replace(/(^|\/)index\.html$/, '$1'), lang: '', title: '', titles: 0, description: '', robots: '', canonical: '', canonicals: 0, alternates: {}, alternateLinks: [], scripts: [], h1: [], h2: [], ids: new Set(), links: [], loads: [], data: [], images: 0, imagesWithoutAlt: 0, imagesWithoutSize: 0, mainImage: '', text: '' };
  let capture = null;
  let raw = '';
  const texts = [];
  for (const token of tokens(html)) {
    if (token.text !== undefined) {
      if (token.raw) { if (raw === 'json') page.data.push(token.text); else page.scripts.push(token.text); }
      else { if (capture) capture.text += token.text; texts.push(token.text); }
      continue;
    }
    const { name, close, attrs } = token;
    if (close) {
      if (capture && capture.name === name) {
        const text = squeeze(capture.text);
        if (name === 'title') page.title = text;
        else if (name === 'h1' || name === 'h2') page[name].push(text);
        else if (name === 'a') capture.link.text = text;
        capture = null;
      }
      continue;
    }
    if (attrs.id) page.ids.add(attrs.id);
    if (name === 'html') page.lang = attrs.lang || '';
    if (name === 'title') { page.titles += 1; capture = { name, text: '' }; }
    if (name === 'h1' || name === 'h2') capture = { name, text: '' };
    if (name === 'meta' && attrs.name === 'description') page.description = attrs.content;
    if (name === 'meta' && attrs.name === 'robots') page.robots = attrs.content;
    if (name === 'link') {
      const rel = (attrs.rel || '').toLowerCase();
      if (rel === 'canonical') { page.canonical = attrs.href; page.canonicals += 1; }
      else if (rel === 'alternate' && attrs.hreflang) { page.alternates[attrs.hreflang] = attrs.href; page.alternateLinks.push(`${attrs.hreflang} ${attrs.href}`); }
      else page.loads.push(attrs.href);
    }
    if (name === 'a' && attrs.href !== undefined) {
      const link = { href: attrs.href, hreflang: attrs.hreflang || '', label: attrs['aria-label'] || '', text: '' };
      page.links.push(link);
      if (!capture) capture = { name, text: '', link };
    }
    if (name === 'script') { raw = attrs.type === 'application/ld+json' ? 'json' : ''; if (attrs.src) page.loads.push(attrs.src); }
    if (['img', 'source', 'iframe', 'video', 'audio', 'embed'].includes(name)) for (const key of ['src', 'srcset', 'poster']) if (attrs[key]) page.loads.push(attrs[key]);
    if (name === 'img') {
      page.images += 1;
      if (attrs.alt === undefined) page.imagesWithoutAlt += 1;
      if (!attrs.width || !attrs.height) page.imagesWithoutSize += 1;
      if (attrs.fetchpriority === 'high' && !page.mainImage) page.mainImage = attrs.src;
    }
  }
  page.text = squeeze(texts.join(' '));
  return page;
}

function htmlFiles(root, folder = '') {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => {
    const relative = folder + entry.name;
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : htmlFiles(root, `${relative}/`);
    return entry.name.endsWith('.html') ? [relative] : [];
  });
}

/** Every page with its links resolved: `to` is the file it reaches, or null when there is none. */
function inventory(root) {
  const pages = new Map(htmlFiles(root).sort().map(file => [file, readPage(root, file)]));
  const isFile = relative => fs.existsSync(path.join(root, relative)) && fs.statSync(path.join(root, relative)).isFile();
  const resolve = (from, href) => {
    const url = new URL(href, BASE + from);
    if (url.origin + '/' !== BASE) return { external: url.href };
    const relative = decodeURIComponent(url.pathname.slice(1));
    const anchor = url.hash.slice(1);
    for (const file of relative === '' || relative.endsWith('/') ? [`${relative}index.html`] : [relative]) if (isFile(file)) return { to: file, anchor };
    // GitHub Pages answers a folder without its slash with a redirect: a link must give the final address.
    return isFile(`${relative}/index.html`) ? { to: `${relative}/index.html`, anchor, redirect: true } : { to: null, anchor };
  };
  for (const page of pages.values()) {
    for (const link of page.links) if (!/^(mailto:|tel:|javascript:|data:)/i.test(link.href)) Object.assign(link, resolve(page.file, link.href));
    page.inbound = new Set();
    page.external = [...new Set(page.links.filter(link => link.external).map(link => link.external))];
  }
  for (const page of pages.values()) for (const link of page.links) if (link.to && link.to !== page.file && pages.has(link.to)) pages.get(link.to).inbound.add(page.file);
  // How many clicks from the home page of the same language (language links do not count).
  const homes = new Map([...pages.values()].filter(page => /^(([a-z]{2}(-[a-z]{2})?)\/)?index\.html$/.test(page.file)).map(page => [page.lang, page.file]));
  for (const home of homes.values()) {
    const seen = new Map([[home, 0]]);
    for (const [file, depth] of seen) for (const link of pages.get(file).links) if (link.to && pages.has(link.to) && !link.hreflang && !seen.has(link.to)) seen.set(link.to, depth + 1);
    for (const [file, depth] of seen) if (pages.get(file).lang === pages.get(home).lang) pages.get(file).depth = depth;
  }
  return pages;
}

const indexable = page => !/noindex/i.test(page.robots);

/** Everything wrong with the pages, one sentence each. */
function problems(root, pages = inventory(root)) {
  const found = [];
  const fail = (page, message) => found.push(`${page.file || page}: ${message}`);
  const byUrl = new Map([...pages.values()].map(page => [page.url, page]));
  const sitemapFile = path.join(root, 'sitemap.xml');
  const sitemap = fs.existsSync(sitemapFile) ? fs.readFileSync(sitemapFile, 'utf8') : '';
  const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => decode(match[1]));

  const seen = { title: new Map(), description: new Map() };
  for (const page of pages.values()) {
    if (page.titles !== 1 || !page.title) fail(page, `needs one title, has ${page.titles}`);
    if (UTILITY.has(page.file)) { if (indexable(page)) fail(page, 'a utility page must stay out of search results (noindex)'); }
    else {
      if (page.h1.length !== 1 || !page.h1[0]) fail(page, `needs one h1, has ${page.h1.length}`);
      if (!page.description) fail(page, 'no description');
      if (page.canonicals !== 1 || page.canonical !== page.url) fail(page, `its canonical address must be its own (${page.url}), found "${page.canonical}"`);
      for (const key of ['title', 'description']) {
        const other = seen[key].get(page[key]);
        if (other) fail(page, `same ${key} as ${other}`);
        seen[key].set(page[key], page.file);
      }
      if (![...page.inbound].some(file => file !== page.file)) fail(page, 'no page of the site links to it');
      if (page.depth === undefined && !OUT_OF_SITEMAP.has(page.file)) fail(page, 'cannot be reached from the home page of its language');
    }
    if (page.imagesWithoutAlt) fail(page, `${page.imagesWithoutAlt} image(s) without alt`);
    if (page.imagesWithoutSize) fail(page, `${page.imagesWithoutSize} image(s) without width and height`);

    for (const link of page.links) {
      if (/^javascript:/i.test(link.href)) fail(page, 'a link needs a script to work');
      if (link.external) { if (!/^https:/.test(link.external)) fail(page, `${link.external} is not https`); continue; }
      if (link.to === undefined) continue;
      if (link.to === null) { fail(page, `dead link: ${link.href}`); continue; }
      if (link.redirect || /index\.html/.test(link.href)) fail(page, `${link.href} is not the final address of the page`);
      if (link.anchor && pages.has(link.to) && !pages.get(link.to).ids.has(link.anchor)) fail(page, `${link.href} points to a missing id`);
      if (!link.text && !link.label) fail(page, `${link.href} has no text`);
    }

    if (new Set(page.alternateLinks.map(link => link.split(' ')[0])).size !== page.alternateLinks.length) fail(page, 'announces a language twice');
    if (page.alternateLinks.length && page.alternates['x-default'] !== page.alternates.en) fail(page, 'must announce its English version by default (x-default)');
    // Languages: a page lists itself, and every page it lists lists it back with the right code.
    const languages = Object.entries(page.alternates);
    if (languages.length) {
      if (!languages.some(([code, href]) => code === page.lang && href === page.url)) fail(page, 'does not list itself among its languages');
      for (const [code, href] of languages) {
        const other = byUrl.get(href);
        if (!other) { fail(page, `${code}: ${href} has no page`); continue; }
        if (code !== 'x-default' && other.lang !== code) fail(page, `${href} is announced as ${code} but its language is ${other.lang}`);
        if (JSON.stringify(other.alternates) !== JSON.stringify(page.alternates)) fail(page, `${href} does not announce the same languages`);
        if (indexable(other) !== indexable(page)) fail(page, `${href} is not in the same state for search engines`);
      }
      // The language menu leads to these pages, and to nothing else (never a home page in place of a translation).
      const menu = new Set(page.links.filter(link => link.hreflang && !/\.mp4/.test(link.href)).map(link => pages.get(link.to)?.url));
      for (const [code, href] of languages) if (code !== 'x-default' && !menu.has(href)) fail(page, `the language menu does not lead to ${href}`);
      for (const href of menu) if (!languages.some(([, value]) => value === href)) fail(page, `the language menu leads to ${href}, which is not this page in another language`);
    }

    // Nothing is loaded from elsewhere: no tracker, no remote font, no remote script (see the privacy policy).
    for (const address of page.loads) if (/^(https?:)?\/\//.test(address) && !address.startsWith(BASE)) fail(page, `loads ${address} from another site`);
    // Nor asked for by a script, written in the page or in a file of the site. One exception: the visit counter
    // that privacy.html describes, recognised by its hash (check.js says on which pages it may be).
    const files = page.loads.filter(address => /\.js$/.test(address) && !/^(https?:)?\/\//.test(address)).map(address => path.join(root, path.dirname(page.file), address)).filter(file => fs.existsSync(file));
    if (!ASKS_ELSEWHERE.has(page.file) && [...page.scripts, ...files.map(file => fs.readFileSync(file, 'utf8')).filter(code => !isVisitCounter(code))].some(code => REQUEST.test(code))) fail(page, 'a script of the page can send a request');
    if (/https?:\/\/(localhost|127\.0\.0\.1)|[?&]utm_/.test(page.canonical + Object.values(page.alternates).join(' ') + page.links.map(link => link.href).join(' '))) fail(page, 'holds a local or a campaign address');

    for (const text of page.data) {
      let data;
      try { data = JSON.parse(text); } catch (error) { fail(page, `a data block is not valid JSON (${error.message})`); continue; }
      if (data['@type'] === 'BreadcrumbList') {
        const items = data.itemListElement || [];
        if (items.length < 2 || items.some((item, index) => item.position !== index + 1 || !byUrl.has(item.item))) fail(page, 'its breadcrumb data names a page that does not exist');
        if (items.length && items[items.length - 1].item !== page.url) fail(page, 'its breadcrumb data must end with the page itself');
        if (items.length && !page.text.includes(items[items.length - 1].name)) fail(page, 'its breadcrumb data is not what the page shows');
      }
      if (data['@type'] === 'FAQPage') for (const item of data.mainEntity) if (!page.text.includes(squeeze(item.name)) || !page.text.includes(squeeze(item.acceptedAnswer.text))) fail(page, `the question "${item.name}" of its data is not what the page shows`);
      if (data['@type'] === 'SoftwareApplication') {
        for (const offer of data.offers) if (!new RegExp(`(^|\\D)${offer.price}(\\D|$)`).test(page.text)) fail(page, `the price ${offer.price} of its data is not on the page`);
        if (!page.text.includes(data.softwareVersion)) fail(page, `the version ${data.softwareVersion} of its data is not on the page`);
      }
    }
  }

  // For each address, the sitemap and the page announce the same languages, each once, with English by default.
  for (const block of sitemap.split('<url>').slice(1)) {
    const page = byUrl.get(decode((/<loc>([^<]*)<\/loc>/.exec(block) || [])[1] || ''));
    if (!page) continue;
    const listed = [...block.matchAll(/<xhtml:link\b([^>]*)>/g)].map(match => `${(/hreflang="([^"]*)"/.exec(match[1]) || [])[1]} ${decode((/href="([^"]*)"/.exec(match[1].replace(/hreflang="[^"]*"/, '')) || [])[1] || '')}`);
    if (listed.slice().sort().join('\n') !== page.alternateLinks.slice().sort().join('\n')) found.push(`sitemap.xml: ${page.url} does not announce the same languages as the page itself`);
  }

  // The sitemap lists the pages to find in search results: all of them, and only them.
  if (new Set(locs).size !== locs.length) found.push('sitemap.xml: an address is listed twice');
  for (const loc of locs) {
    const page = byUrl.get(loc);
    if (!page) found.push(`sitemap.xml: ${loc} has no page`);
    else if (!indexable(page)) found.push(`sitemap.xml: ${loc} asks not to be indexed`);
  }
  for (const page of pages.values()) if (indexable(page) && !OUT_OF_SITEMAP.has(page.file) && !locs.includes(page.url)) fail(page, 'missing from the sitemap');

  // Everything in this folder is published: working notes and exports belong elsewhere.
  for (const name of fs.readdirSync(root)) if (/\.(md|csv|xlsx?|log|bak|orig)$/i.test(name) || /^(\.env|AVAL-CLAUDE)/i.test(name)) found.push(`${name}: a working file at the root of the site would be published`);
  return found;
}

const FAMILIES = page => { const found = Object.entries(page.alternates).find(([code]) => code === 'en'); return found ? found[1].slice(BASE.length) || 'home' : page.file; };
const COLUMNS = {
  family: FAMILIES, lang: page => page.lang, url: page => page.url, file: page => page.file, http: () => 'unknown (local copy)',
  robots: page => page.robots || 'index (no tag)', in_sitemap: (page, context) => (context.locs.has(page.url) ? 'yes' : 'no'), canonical: page => (page.canonical === page.url ? 'self' : page.canonical || 'none'),
  hreflang: page => Object.keys(page.alternates).join(' '), title: page => page.title, title_length: page => [...page.title].length, description: page => page.description, description_length: page => [...page.description].length,
  h1: page => page.h1.join(' | '), h2: page => page.h2.join(' | '), words: page => page.text.split(' ').length, depth: page => page.depth ?? 'unknown', pages_linking_in: page => page.inbound.size,
  internal_links: page => new Set(page.links.filter(link => link.to && link.to !== page.file).map(link => link.to)).size, external_links: page => page.external.length,
  data: page => page.data.map(text => { try { return JSON.parse(text)['@type']; } catch (_) { return 'invalid'; } }).join(' '), main_image: page => (page.mainImage ? path.basename(page.mainImage) : 'none'), images: page => page.images,
  links_to_download: page => (page.links.some(link => /(^|\/)(download|telecharger|descargar|baixar|herunterladen)\/index\.html$/.test(link.to || '')) ? 'yes' : 'no'), links_to_pricing: page => (page.links.some(link => link.anchor === 'pricing') ? 'yes' : 'no'), bytes: page => page.bytes,
};
function toCsv(root, pages) {
  const sitemap = path.join(root, 'sitemap.xml');
  const context = { locs: new Set(fs.existsSync(sitemap) ? [...fs.readFileSync(sitemap, 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]) : []) };
  const cell = value => (/[",\n;]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value));
  return `\ufeff${[Object.keys(COLUMNS).join(','), ...[...pages.values()].map(page => Object.values(COLUMNS).map(read => cell(read(page, context))).join(','))].join('\n')}\n`;
}

module.exports = { inventory, problems, toCsv };

if (require.main === module) {
  const option = name => { const at = process.argv.indexOf(name); return at < 0 ? '' : process.argv[at + 1]; };
  const root = path.resolve(option('--root') || __dirname);
  const pages = inventory(root);
  const csv = option('--csv');
  if (csv) {
    if (!path.relative(root, path.resolve(csv)).startsWith('..')) { console.error('The export must be written outside the site: this folder is published.'); process.exit(1); }
    fs.writeFileSync(csv, toCsv(root, pages));
  }
  const found = problems(root, pages);
  if (found.length) console.error(`${found.join('\n')}\n\n${found.length} problem(s)`);
  else console.log(`OK: ${pages.size} pages read`);
  process.exit(found.length ? 1 : 0);
}
