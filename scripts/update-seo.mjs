import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const BASE_URL = 'https://portfolio-dileno.vercel.app';
const ROOT = path.resolve(import.meta.dirname, '..');

const PAGE_META = {
  'index.html': { loc: `${BASE_URL}/`, changefreq: 'weekly', priority: '1.0' },
  'sobre.html': { loc: `${BASE_URL}/sobre.html`, changefreq: 'monthly', priority: '0.8' },
  'skills.html': { loc: `${BASE_URL}/skills.html`, changefreq: 'monthly', priority: '0.8' },
  'servicos.html': { loc: `${BASE_URL}/servicos.html`, changefreq: 'monthly', priority: '0.8' },
  'projetos.html': { loc: `${BASE_URL}/projetos.html`, changefreq: 'weekly', priority: '0.9' },
};

const SHARED_ASSETS = ['styles.css', 'estilos.css', 'script.js'];

function runGit(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function getLastModifiedIso(files) {
  // Se algum arquivo relevante tiver alteração local não commitada, usa o mtime mais recente
  const status = runGit(['status', '--porcelain', '--', ...files]);
  if (status) {
    let latestMs = 0;
    for (const file of files) {
      const fullPath = path.join(ROOT, file);
      if (fs.existsSync(fullPath)) {
        latestMs = Math.max(latestMs, fs.statSync(fullPath).mtimeMs);
      }
    }
    if (latestMs > 0) {
      return new Date(latestMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
  }

  // Caso contrário, usa a data do último commit que alterou o arquivo ou seus assets
  const gitDate = runGit(['log', '-1', '--format=%cI', '--', ...files]);
  if (gitDate) {
    return new Date(gitDate).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function discoverHtmlPages() {
  const entries = fs.readdirSync(ROOT, { withFileTypes: true });
  const htmlFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => entry.name);

  // Garante ordem consistente: index.html primeiro, depois páginas conhecidas e novas em ordem alfabética
  const knownOrder = Object.keys(PAGE_META);
  htmlFiles.sort((a, b) => {
    const idxA = knownOrder.indexOf(a);
    const idxB = knownOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  return htmlFiles;
}

function buildSitemapXml(pages) {
  const urls = pages.map((file) => {
    const meta = PAGE_META[file] || {
      loc: `${BASE_URL}/${file}`,
      changefreq: 'monthly',
      priority: '0.7',
    };
    const deps = file === 'projetos.html' ? [file, ...SHARED_ASSETS] : [file, 'styles.css', 'script.js'];
    const lastmod = getLastModifiedIso(deps);

    return [
      '  <url>',
      `    <loc>${meta.loc}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      `    <changefreq>${meta.changefreq}</changefreq>`,
      `    <priority>${meta.priority}</priority>`,
      '  </url>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

function buildRobotsTxt(lastSyncIso) {
  return [
    '# robots.txt - Portfolio Dileno Tavares',
    `# Ultima sincronizacao automatica: ${lastSyncIso}`,
    'User-agent: *',
    'Allow: /',
    'Allow: /assets/',
    'Allow: /assets/images/',
    'Disallow: /admin/',
    'Disallow: /wp-admin/',
    'Disallow: /private/',
    'Disallow: /config/',
    'Disallow: /cgi-bin/',
    'Disallow: /tmp/',
    'Disallow: /scripts/',
    'Disallow: /*.log$',
    'Disallow: /*.env$',
    '',
    `Sitemap: ${BASE_URL}/sitemap-v2.xml`,
    `Sitemap: ${BASE_URL}/sitemap.xml`,
    '',
  ].join('\n');
}

const pages = discoverHtmlPages();
const sitemapContent = buildSitemapXml(pages);
const syncTimestamp = getLastModifiedIso([...pages, ...SHARED_ASSETS]);
const robotsContent = buildRobotsTxt(syncTimestamp);

fs.writeFileSync(path.join(ROOT, 'sitemap-v2.xml'), sitemapContent, 'utf8');
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemapContent, 'utf8');
fs.writeFileSync(path.join(ROOT, 'robots.txt'), robotsContent, 'utf8');

console.log(`SEO atualizado automaticamente (${pages.length} URLs) em ${syncTimestamp}`);
