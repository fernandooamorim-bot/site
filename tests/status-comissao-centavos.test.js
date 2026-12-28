const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({});
for (const file of ['colunas-constantes', 'gestao-eventos-financeiro']) {
  vm.runInContext(fs.readFileSync(file + '.js', 'utf8'), ctx);
}

function consultar(complemento, status) {
  const evento = ['E1'];
  evento[22] = 1480;
  const movimentos = [[]];
  for (const valor of [493, ...Array(8).fill(123.33), complemento]) {
    const linha = [];
    linha[1] = 'COMISSAO_GERADA';
    linha[3] = 'E1';
    linha[6] = valor;
    linha[15] = valor === complemento ? status : 'PROCESSADO';
    movimentos.push(linha);
  }
  const mapa = ctx.agruparComissoesFinanceirasPorEvento_(movimentos);
  return ctx.lerComissaoEvento_('E1', [evento], movimentos, mapa);
}

test('a soma de parcelas pagas fecha em centavos na listagem da dashboard', () => {
  const c = consultar(0.36, 'PROCESSADO');
  assert.equal(c.status, 'QUITADO');
  assert.equal(c.valores.gerado, 1480);
  assert.equal(c.valores.pago, 1480);
  assert.equal(c.valores.pendente, 0);
  assert.equal(c.acoes.podeFechar, false);
});

test('um centavo real ainda distingue comissão parcial de pendente', () => {
  assert.equal(consultar(0.35, 'PROCESSADO').status, 'PARCIAL');
  const c = consultar(0.36, 'PENDENTE');
  assert.equal(c.status, 'PENDENTE');
  assert.equal(c.valores.pendente, 0.36);
  assert.equal(c.acoes.podeFechar, true);
});
