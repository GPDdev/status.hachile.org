import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The Site repository owns these three sections. Keep the status dashboard and
// the rest of this page in this repository so a directory refresh cannot replace them.
const pagePath = new URL('../index.html', import.meta.url);
const sourcePath = process.argv[2];
if (!sourcePath) throw new Error('Usage: node scripts/sync-showcase.mjs <site-index.html>');
// The current workflow also supports Site revisions from before the exhibition.
const data = join(dirname(sourcePath), '_data', 'showcase.html');
const source = await readFile(existsSync(data) ? data : sourcePath, 'utf8');
let page = await readFile(pagePath, 'utf8');

function sectionRange(html, id) {
  let start = -1;
  let depth = 0;
  for (const tag of html.matchAll(/<\/?section\b[^>]*>/gi)) {
    if (start < 0) {
      if (!tag[0].includes(`id="${id}"`)) continue;
      start = tag.index;
    }
    depth += tag[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return [start, tag.index + tag[0].length];
  }
  throw new Error(`Missing or incomplete section #${id}`);
}

function statusDirectory(original) {
  const links = [...original.matchAll(/<a class="site-link" href="([^"]+)"/g)];
  if (!links.some(link => link[1] === 'https://status.hachile.org/')) {
    throw new Error('The public Site directory does not yet list Hachile Status');
  }
  let directory = original;
  if (!links.some(link => link[1] === 'https://site.hachile.org/')) {
    const entry = '          <li><a class="site-link" href="https://site.hachile.org/"><span class="site-name">The Hachile Project<span class="site-arrow" aria-hidden="true">↗</span></span><span class="site-description">跟着橘猫从清晨逛到午夜，在七幅插画里探访 Hachile 的个人网站。</span><span class="site-domain">site.hachile.org</span></a></li>';
    const [start, end] = sectionRange(directory, 'branch-work');
    const branch = directory.slice(start, end);
    if (!branch.includes('</ul>')) throw new Error('Missing project list');
    directory = directory.slice(0, start) + branch.replace(/^[ \t]*<\/ul>/m, match => entry + '\n' + match) + directory.slice(end);
  }
  const groups = [...directory.matchAll(/<h3 id="(branch-[\w-]+)-title">([^<]+)<\/h3>/g)];
  if (!groups.length) throw new Error('The public directory contains no categories');
  const nav = groups.map(([, id, label]) => `<a href="#${id}">${label}</a>`).join('');
  return directory
    .replace(/<header class="section-heading">[\s\S]*?<\/header>/,
      `<h2 id="directory-title">站点目录</h2>\n      <nav class="category-links" aria-label="站点分类">${nav}</nav>`)
    .replace(/<header class="branch-heading">[\s\S]*?(<h3[^>]*>.*?<\/h3>)[\s\S]*?<\/header>/g, '$1')
    .replace(/<p class="directory-note">[\s\S]*?<\/p>/, '<p class="directory-note"><a href="https://site.hachile.org/">去看 Hachile 漫游记 ↗</a></p>');
}

// Import the original writing and links, with the status page's own navigation.
function showcaseSection(id, section) {
  if (id === 'directory') return statusDirectory(section);
  if (id === 'purpose') {
    return section.replace(/<header class="purpose-heading">[\s\S]*?<\/header>/,
      '<h2 id="purpose-title">关于 Hachile</h2>');
  }
  return section
    .replace(/<header class="section-heading">[\s\S]*?<\/header>/, '<h2 id="changelog-title">更新日志</h2>')
    .replace(/<summary>[\s\S]*?<\/summary>/, '<summary>更早的更新记录</summary>');
}

for (const id of ['directory', 'purpose', 'changelog']) {
  const [start, end] = sectionRange(page, id);
  const original = source.slice(...sectionRange(source, id));
  const section = showcaseSection(id, original);
  if (!section.includes(`id="${id}-title"`) || section.includes('class="section-kicker"')) {
    throw new Error(`Unexpected Site markup in #${id}`);
  }
  page = page.slice(0, start) + section + page.slice(end);
}
await writeFile(pagePath, page);
