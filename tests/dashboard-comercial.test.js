const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('três gráficos anuais, seleção mensal e cartões de comissão por vínculo', () => {
  const nodes = {};
  const el = id => nodes[id] ??= {
    dataset: {}, labels: [{}, {}, {}], querySelectorAll() { return this.labels; },
    parentElement: {querySelector: () => ({dataset: {}})},
    classList: {toggle: (key, active) => { nodes[id][key] = active; }}
  };
  const ctx = vm.createContext({window: {}, document: {getElementById: el}});
  vm.runInContext(fs.readFileSync('dashboard-comercial.js', 'utf8'), ctx);
  const contratado = Array.from({length: 12}, (_, i) => ({
    mes: i + 1, valor: 1000, pendente: i === 1 ? 700 : 0, eventos: 1
  }));
  const dados = {
    ano: 2026, vendedorVinculado: true,
    pagamentos: {
      totais: {total: 11300, comissoes: 800, adicionais: 10500},
      meses: [{mes: 1, total: 10000, comissoes: 0, itens: [{dia: 1, descricao: 'Bônus', valor: 10000, avulso: false}]},
        {mes: 2, total: 1300, comissoes: 800, itens: [{dia: 7, descricao: '<img src=x>', valor: 500, avulso: true}]}],
      mesesEncerrados: 2, mediaMensal: 5650, liquidoFechamentos: 750, avulsos: 500, totalLiquido: 1250,
      comissoesRegistradas: {total:1000, origens:[{ano:2025,valor:200},{ano:2026,valor:800}], semFechamento:100}
    },
    comparativo: [{ano: 2025}, {ano: 2026}, {ano: 2027}],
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
  assert.equal(el('cardPagamentosVendedor').hidden, false);
  assert.match(el('resumoPagamentos').innerHTML, /11.300,00/);
  assert.match(el('liquidoFechamentos').textContent, /Pagamentos líquidos registrados em 2026.*1.250,00/);
  const composicao = el('composicaoLiquida');
  assert.match(composicao.innerHTML, /fechamentos confirmados.*750,00/);
  assert.match(el('comissoesRegistradas').innerHTML, /Eventos de 2025.*200,00/);
  assert.match(el('comissoesRegistradas').innerHTML, /sem confirmação da data do pagamento/);
  assert.match(composicao.innerHTML, /Pagamentos avulsos.*500,00/);
  assert.match(composicao.innerHTML, /Total líquido registrado.*1.250,00/);
  assert.match(composicao.innerHTML, /07\/02/);
  assert.doesNotMatch(composicao.innerHTML, /01\/01|<img/);
  assert.equal(composicao.labels[0].textContent, '<img src=x>');
  assert.match(el('resumoPagamentos').innerHTML, /Total de ganhos em 2026/);
  assert.doesNotMatch(el('resumoPagamentos').innerHTML, /Média|media-ganhos/);
  assert.match(el('pagamentosMensais').innerHTML, /Comissões pagas dos eventos.*800,00/);
  assert.match(el('pagamentosMensais').innerHTML, /fevereiro.*1.300,00/);
  assert.doesNotMatch(el('pagamentosMensais').innerHTML, /janeiro|<img/);
  assert.equal(el('pagamentosMensais').labels[0].textContent, '<img src=x>');
  assert.equal(el('detalhesPagamentos').open, true);
  ctx.window.DashboardComercial.render(dados, 0);
  assert.match(el('pagamentosMensais').innerHTML, /janeiro.*10.000,00/);
  for (const mesesEncerrados of [0, 11]) {
    ctx.window.DashboardComercial.render({...dados, pagamentos: {...dados.pagamentos, mesesEncerrados}}, 0);
    assert.doesNotMatch(el('resumoPagamentos').innerHTML, /Média|media-ganhos/);
    assert.match(el('resumoPagamentos').innerHTML, /11.300,00/);
  }
  const encerrado = {...dados.pagamentos, mesesEncerrados: 12, mediaMensal: 941.67};
  ctx.window.DashboardComercial.render({...dados, pagamentos: encerrado}, 2);
  assert.match(el('resumoPagamentos').innerHTML, /Média mensal de ganhos.*941,67.*12 meses/);
  assert.match(el('resumoPagamentos').innerHTML, /Maior valor mensal.*janeiro.*10.000,00/);
  assert.match(el('pagamentosMensais').innerHTML, /fevereiro.*1.300,00/);
  ctx.window.DashboardComercial.render({...dados, vendedorVinculado: false}, 0);
  assert.equal(el('cardAuditoriaComercial').hidden, true);
  assert.equal(el('cardPagamentosVendedor').hidden, true);
  assert.equal(el('resumoPagamentos').textContent, '');
  assert.equal(el('composicaoLiquida').textContent, '');
  assert.equal(el('kpiResultadoCard').hidden, true);
  assert.match(el('kContrato').textContent, /12.000,00/);
  assert.equal(el('comparativoComercial').innerHTML.match(/meta-item/g).length, 3);
});
