const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../comprovante-pix.js'), 'utf8');
const data = vm.runInNewContext(source + '\nComprovantePix.dataPix');
const ler = texto => data(texto, '2027-01-02');

test('aceita data única de PIX efetivado, inclusive em texto com acentos e mês abreviado', () => {
  for (const texto of [
    'PIX realizado em 28/12/2026 às 18:45',
    'Pix enviado em 28 DEZ 2026',
    'Transferência Pix concluída em 28 de dezembro de 2026',
    'Comprovante de Pix • Data da transação 28.12.2026 • 28/12/2026'
  ]) assert.equal(ler(texto), '2026-12-28');
});

test('evita sugerir data de agendamento, erro, emissão isolada, data futura ou conflito', () => {
  for (const texto of [
    'Pix agendado para 28/12/2026',
    'Pix não realizado em 28/12/2026',
    'Pix pendente em 28/12/2026',
    'Comprovante de Pix emitido em 28/12/2026',
    'Pix realizado em 28/12/2026 - emissão em 29/12/2026',
    'Pix realizado em 03/01/2027',
    'Pix realizado em 29/02/2026',
    'TED realizada em 28/12/2026'
  ]) assert.equal(ler(texto), '');
});
