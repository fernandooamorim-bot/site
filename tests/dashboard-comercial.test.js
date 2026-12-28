const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('três gráficos anuais, seleção mensal e cartões de comissão por vínculo', () => {
  const nodes = {};
  const el = id => nodes[id] ??= {
    dataset: {}, parentElement: {querySelector: () => ({dataset: {}})},
    classList: {toggle: (key, active) => { nodes[id][key] = active; }}
  };
  const ctx = vm.createContext({window: {}, document: {getElementById: el}});
  vm.runInContext(fs.readFileSync('dashboard-comercial.js', 'utf8'), ctx);
  const contratado = Array.from({length: 12}, (_, i) => ({
    mes: i + 1, valor: 1000, pendente: i === 1 ? 700 : 0, eventos: 1
  }));
  const dados = {
    vendedorVinculado: true, comparativo: [{ano: 2025}, {ano: 2026}, {ano: 2027}],
    resumo: {financeiro: {contrato: 12000, recebido: 11300, pendente: 700}, eventos: {total: 12}},
    visaoMensal: {contratado, recebidoHibrido: [{mes: 2, valor: 300}],
      comissaoGeradaEvento: [{mes: 2, valor: 30}], comissaoPagaEvento: [{mes: 2, valor: 10}],
      totais: {comissaoGeradaEvento: 100, comissaoPagaEvento: 80, comissaoPendenteEvento: 20}}
  };
  ctx.window.DashboardComercial.render(dados, 2);
  const graficos = el('graficosComerciais').innerHTML;
  assert.equal(graficos.match(/class="bar /g).length, 36);
  assert.equal(graficos.match(/mes-selecionado/g).length, 3);
  assert.match(el('maiorSaldoComercial').textContent, /fevereiro.*700,00/);
  assert.match(el('kPendente').textContent, /700,00/);
  assert.match(el('kRiscos').textContent, /20,00/);
  assert.equal(el('cardAuditoriaComercial').hidden, false);
  ctx.window.DashboardComercial.render({...dados, vendedorVinculado: false}, 0);
  assert.equal(el('cardAuditoriaComercial').hidden, true);
  assert.equal(el('kpiResultadoCard').hidden, true);
  assert.match(el('kContrato').textContent, /12.000,00/);
  assert.equal(el('comparativoComercial').innerHTML.match(/meta-item/g).length, 3);
});
