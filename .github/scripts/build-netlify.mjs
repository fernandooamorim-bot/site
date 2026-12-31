import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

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

if (process.env.CONTEXT === 'branch-deploy' && process.env.BRANCH === 'espelho') {
  const banner = '<aside role="status" style="position:fixed;bottom:var(--fa-nav-altura, calc(4.5rem + env(safe-area-inset-bottom, 0px)));left:50%;z-index:10000;transform:translateX(-50%);padding:.35rem .75rem;border-radius:.4rem;background:#713f12;color:#fff;font:600 .75rem system-ui;text-align:center;pointer-events:none">Espelho · dados reais · alterações gravam em produção</aside>';
  for (const file of trackedFiles.filter((path) => path.endsWith('.html'))) {
    const path = join('dist', file);
    let html = await readFile(path, 'utf8');
    if (file === 'form-orcamento.html' && process.env.ESPELHO_BLOQUEAR_PDF === '1') {
      const gerar = 'async function enviarOrcamento_() {';
      if (!html.includes(gerar)) throw new Error('Ação de geração de orçamento não encontrada.');
      html = html.replace(gerar, gerar + "\n      return setStatus_('Geração pausada no Espelho. O Apps Script atual ainda não tem a correção de valores do PDF.', 'err');");
    }
    const aviso = file === 'agenda.html'
      ? banner.replace('role="status"', 'role="status" id="avisoEspelho"')
      : banner;
    await writeFile(path, html.replace(/<body\b[^>]*>/i, (body) => body + '\n' + aviso));
  }

  const manifestPath = join('dist', 'site.webmanifest');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.name = 'Agenda FA — Espelho de Produção';
  manifest.short_name = 'Agenda Espelho';
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  await writeFile('dist/_headers', '/*\n  X-Robots-Tag: noindex, nofollow\n');
}

console.log(`Pacote Netlify preparado com ${trackedFiles.length} arquivos.`);
