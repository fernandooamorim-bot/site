const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../duracoes-agenda.js'), 'utf8'), {window});

test('cadastro e edição usam a duração em minutos, inclusive na configuração padrão em horas', () => {
  const {opcoes, minutos} = window.DuracoesAgenda;
  assert.deepEqual(Array.from(opcoes(['2h', '120', '1h30', '45', '1h 05 min'])), [120, 90, 45, 65]);
  assert.deepEqual(Array.from(opcoes(['', '0', 'invalido'])), [120]);
  assert.equal(minutos('2h60'), 0);
  assert.equal(minutos(0), 0);
  assert.equal(minutos('2h'), 120);
});
