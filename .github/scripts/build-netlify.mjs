import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const { BRANCH, CONTEXT } = process.env;
const ambientes = {
  homologacao: {
    nome: 'Homologação',
    nomeCurto: 'Agenda Teste',
    api: process.env.AGENDA_HOMOLOGACAO_API_URL,
    cliente: process.env.AGENDA_HOMOLOGACAO_CLIENT_ID
  },
  revisao: {
    nome: 'Revisão',
    nomeCurto: 'Agenda Revisão',
    api: process.env.AGENDA_REVISAO_API_URL,
    cliente: process.env.AGENDA_REVISAO_CLIENT_ID,
    aviso: process.env.AGENDA_REVISAO_AVISO
  }
};
const ambiente = CONTEXT === 'branch-deploy' && Object.hasOwn(ambientes, BRANCH) && ambientes[BRANCH];
if (CONTEXT && CONTEXT !== 'production' && !ambiente) {
  throw new Error('Use homologacao ou revisao para validar a Agenda fora de produção.');
}
if (ambiente && (
  !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(ambiente.api ?? '') ||
  !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(ambiente.cliente ?? '') ||
  (BRANCH === 'revisao' && !ambiente.aviso)
)) {
  throw new Error('Backend, cliente OAuth e identificação do ambiente precisam estar configurados.');
}

const trackedFiles = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => /^(?:[\w-]+\.(?:html|css|js|webmanifest)|img\/[\w/.-]+\.(?:png|ico|jpe?g|webp|svg|avif|gif))$/i.test(file))
  .filter((file) => !/(?:^|\/)[.]|\.backup|(?:^|[-_.])demo(?:[-_.]|$)/i.test(file));

for (const required of ['index.html', 'site.webmanifest', 'sw-agenda.js', 'cal.html']) {
  if (!trackedFiles.includes(required)) {
    throw new Error(`Arquivo de publicação ausente: ${required}`);
  }
}

// O Netlify pode restaurar o diretório publicado pelo build anterior.
await rm('dist', { recursive: true, force: true });
await mkdir('dist');
for (const file of trackedFiles) {
  const destination = join('dist', file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(file, destination);
}

if (ambiente) {
  const authPath = join('dist', 'auth.js');
  const auth = await readFile(authPath, 'utf8');
  const apiDeclaration = /^  const API_URL = '[^']+';/m;
  const clientDeclaration = /^  const CLIENT_ID = '[^']+';/m;
  const reviewDeclaration = /^  const AVISO_REVISAO = '';/m;
  if (!apiDeclaration.test(auth) || !clientDeclaration.test(auth) || !reviewDeclaration.test(auth)) {
    throw new Error('Configuração de autenticação não encontrada no frontend.');
  }
  await writeFile(authPath, auth
    .replace(apiDeclaration, () => `  const API_URL = ${JSON.stringify(ambiente.api)};`)
    .replace(clientDeclaration, () => `  const CLIENT_ID = ${JSON.stringify(ambiente.cliente)};`)
    .replace(reviewDeclaration, () => `  const AVISO_REVISAO = ${JSON.stringify(ambiente.aviso || '')};`));

  const manifestPath = join('dist', 'site.webmanifest');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.name = `Agenda FA — ${ambiente.nome}`;
  manifest.short_name = ambiente.nomeCurto;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  const workerPath = join('dist', 'sw-agenda.js');
  const worker = await readFile(workerPath, 'utf8');
  await writeFile(workerPath, 'self.AGENDA_HOMOLOGACAO = true;\n' + worker);
  await writeFile(join('dist', '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');
}

console.log(`Pacote Netlify preparado com ${trackedFiles.length} arquivos.`);
