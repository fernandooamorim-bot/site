import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const { BRANCH, CONTEXT, AGENDA_HOMOLOGACAO_API_URL, AGENDA_HOMOLOGACAO_CLIENT_ID } = process.env;
const homologacao = CONTEXT === 'branch-deploy' && BRANCH === 'homologacao';
if (CONTEXT && CONTEXT !== 'production' && !homologacao) {
  throw new Error('Use a branch homologacao para validar a Agenda fora de produção.');
}
if (homologacao && (
  !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(AGENDA_HOMOLOGACAO_API_URL ?? '') ||
  !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(AGENDA_HOMOLOGACAO_CLIENT_ID ?? '')
)) {
  throw new Error('Backend e cliente OAuth da homologação precisam estar configurados.');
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

if (homologacao) {
  // Os leitores são carregados só ao anexar um PIX. O arquivo fica no navegador.
  const leitor = 'dist/leitor-pix';
  await mkdir(leitor);
  const recursos = [
    'pdfjs-dist/build/pdf.min.mjs',
    'pdfjs-dist/build/pdf.worker.min.mjs',
    'tesseract.js/dist/tesseract.min.js',
    'tesseract.js/dist/worker.min.js',
    'tesseract.js-core/tesseract-core-lstm.wasm.js',
    'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz'
  ];
  for (const arquivo of recursos) {
    await copyFile(join('node_modules', arquivo), join(leitor, arquivo.split('/').pop()));
  }
  for (const pacote of ['pdfjs-dist', 'tesseract.js', 'tesseract.js-core']) {
    const licenca = pacote === 'tesseract.js' ? 'LICENSE.md' : 'LICENSE';
    await copyFile(join('node_modules', pacote, licenca), join(leitor, pacote + '-LICENSE.txt'));
  }
  const authPath = join('dist', 'auth.js');
  const auth = await readFile(authPath, 'utf8');
  const apiDeclaration = /^  const API_URL = '[^']+';/m;
  const clientDeclaration = /^  const CLIENT_ID = '[^']+';/m;
  if (!apiDeclaration.test(auth) || !clientDeclaration.test(auth)) {
    throw new Error('Configuração de autenticação não encontrada no frontend.');
  }
  await writeFile(authPath, auth
    .replace(apiDeclaration, `  const API_URL = ${JSON.stringify(AGENDA_HOMOLOGACAO_API_URL)};`)
    .replace(clientDeclaration, `  const CLIENT_ID = ${JSON.stringify(AGENDA_HOMOLOGACAO_CLIENT_ID)};`));

  const manifestPath = join('dist', 'site.webmanifest');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.name = 'Agenda FA — Homologação';
  manifest.short_name = 'Agenda Teste';
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  const workerPath = join('dist', 'sw-agenda.js');
  const worker = await readFile(workerPath, 'utf8');
  await writeFile(workerPath, 'self.AGENDA_HOMOLOGACAO = true;\n' + worker);
  await writeFile(join('dist', '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');
}

console.log(`Pacote Netlify preparado com ${trackedFiles.length} arquivos.`);
