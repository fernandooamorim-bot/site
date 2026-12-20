import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
if (branch !== 'teste-github-pages') {
  throw new Error('Gere a prévia somente na branch teste-github-pages.');
}

const config = await readFile('netlify.toml', 'utf8');
const review = Object.fromEntries([...config.matchAll(/^\s+(AGENDA_REVISAO_\w+) = "([^"]+)"$/gm)]
  .map(([, key, value]) => [key, value]));
review.AGENDA_REVISAO_AVISO = 'GitHub Pages · somente consulta · dados de produção';

execFileSync(process.execPath, ['.github/scripts/build-netlify.mjs'], {
  env: { ...process.env, ...review, BRANCH: 'revisao', CONTEXT: 'branch-deploy' },
  stdio: 'inherit'
});

const originalAuth = await readFile('auth.js', 'utf8');
const reviewAuth = await readFile('dist/auth.js', 'utf8');
if (!reviewAuth.includes(JSON.stringify(review.AGENDA_REVISAO_CLIENT_ID)) ||
    originalAuth.includes(review.AGENDA_REVISAO_CLIENT_ID)) {
  throw new Error('A prévia exige o cliente OAuth de somente consulta.');
}

await mkdir('docs', { recursive: true });
await rm('docs/previa', { recursive: true, force: true });
await rm('dist/_headers', { force: true });
await rename('dist', 'docs/previa');
await writeFile('docs/.nojekyll', '');
await writeFile('docs/robots.txt', 'User-agent: *\nDisallow: /\n');

for (const file of await readdir('docs/previa')) {
  if (!/\.(html|js)$/.test(file)) continue;
  const destination = join('docs/previa', file);
  // O domínio do Pages já hospedou a Agenda com sessão operacional.
  const contents = (await readFile(destination, 'utf8'))
    .replace(/\b(auth_(?:email|nome|perfil|pagina_inicial|session)|agenda_cache_|agenda_novidades_|agenda-offline-)/g, 'pages_$1')
    .replace("if (key !== AGENDA_OFFLINE_CACHE)", "if (key.startsWith('pages_agenda-offline-') && key !== AGENDA_OFFLINE_CACHE)")
    .replace("/agenda|sistema-fa/i.test", "/^pages_agenda-offline-/i.test");
  if (file.endsWith('.html')) {
    await writeFile(destination, contents.replace(/<head>/i, '<head>\n<meta name="robots" content="noindex, nofollow">'));
    await writeFile(join('docs', file), [
      '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
      '<meta name="robots" content="noindex, nofollow">',
      '<title>Agenda FA — prévia</title></head>',
      `<body><a href="./previa/${file}">Abrir a prévia da Agenda</a>`,
      `<script>location.replace("./previa/${file}" + location.search + location.hash);</script></body></html>\n`
    ].join('\n'));
  } else {
    await writeFile(destination, contents);
  }
}

// Retira o service worker legado da raiz sem afetar a prévia em /previa/.
await writeFile('docs/sw-agenda.js', [
  "self.addEventListener('install', () => self.skipWaiting());",
  "self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()));"
].join('\n') + '\n');
