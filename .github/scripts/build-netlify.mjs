import { execFileSync } from 'node:child_process';
import { copyFile, mkdir } from 'node:fs/promises';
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

await mkdir('dist');
for (const file of trackedFiles) {
  const destination = join('dist', file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(file, destination);
}

console.log(`Pacote Netlify preparado com ${trackedFiles.length} arquivos.`);
