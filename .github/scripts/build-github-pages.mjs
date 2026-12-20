import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
if (branch !== 'teste-github-pages') {
  throw new Error('Gere a prévia somente na branch teste-github-pages.');
}

const integral = process.argv.includes('--integral');
const ambiente = integral ? 'homologacao' : 'revisao';
const namespace = integral ? 'pages_integral_' : 'pages_';
const pasta = integral ? 'teste-integral' : 'previa';
const destino = join('docs', pasta);
const config = await readFile('netlify.toml', 'utf8');
const prefixoConfig = integral ? 'AGENDA_HOMOLOGACAO_' : 'AGENDA_REVISAO_';
const vars = Object.fromEntries([...config.matchAll(/^\s+(AGENDA_\w+) = "([^"]+)"$/gm)]
  .filter(([, key]) => key.startsWith(prefixoConfig)).map(([, key, value]) => [key, value]));
if (!integral) vars.AGENDA_REVISAO_AVISO = 'GitHub Pages · somente consulta · dados de produção';

execFileSync(process.execPath, ['.github/scripts/build-netlify.mjs'], {
  env: { ...process.env, ...vars, BRANCH: ambiente, CONTEXT: 'branch-deploy' },
  stdio: 'inherit'
});

const originalAuth = await readFile('auth.js', 'utf8');
const compiledAuth = await readFile('dist/auth.js', 'utf8');
const client = vars[prefixoConfig + 'CLIENT_ID'];
const api = vars[prefixoConfig + 'API_URL'];
if (!compiledAuth.includes(JSON.stringify(client)) || originalAuth.includes(client) ||
    !compiledAuth.includes(JSON.stringify(api)) || (integral && originalAuth.includes(api))) {
  throw new Error('O pacote precisa usar o backend e o cliente OAuth do ambiente selecionado.');
}

await mkdir('docs', { recursive: true });
await rm(destino, { recursive: true, force: true });
await rm('dist/_headers', { force: true });
await rename('dist', destino);
await writeFile('docs/.nojekyll', '');
await writeFile('docs/robots.txt', 'User-agent: *\nDisallow: /\n');

for (const file of await readdir(destino)) {
  if (!/\.(html|js)$/.test(file)) continue;
  const destination = join(destino, file);
  // O domínio do Pages já hospedou a Agenda com sessão operacional.
  const contents = (await readFile(destination, 'utf8'))
    .replace(/\b(auth_(?:email|nome|perfil|pagina_inicial|session)|agenda_cache_|agenda_novidades_|agenda-offline-)/g, namespace + '$1')
    .replace("if (key !== AGENDA_OFFLINE_CACHE)", `if (key.startsWith('${namespace}agenda-offline-') && key !== AGENDA_OFFLINE_CACHE)`)
    .replace("/agenda|sistema-fa/i.test", `/^${namespace}agenda-offline-/i.test`);
  if (file.endsWith('.html')) {
    let html = contents.replace(/<head>/i, '<head>\n<meta name="robots" content="noindex, nofollow">');
    if (integral) {
      const aviso = '<div style="background:#102a43;color:#fff;text-align:center;padding:6px;font:600 12px system-ui">GitHub Pages · teste integral · dados fictícios</div>';
      html = html.replace(/<body\b[^>]*>/i, inicio => inicio + aviso);
    }
    await writeFile(destination, html);
    if (integral) continue;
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
