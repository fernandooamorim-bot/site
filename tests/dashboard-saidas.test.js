const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dashboard-saidas.js'),'utf8'), {window});
const {recorte, composicao} = window.SaidasAgenda;
const dados = {
  ano: 2026,
  fluxo: [
    {mes:1, entradasLiquidas:500, folha:100, comissao:40, outrasSaidas:70.01, saidas:210.01},
    {mes:2, entradasLiquidas:0, outrasSaidas:50, saidas:50}
  ],
  itens: [
    {categoria:'Produção',valor:60.01,pagamento:'2026-01-01',vencimento:'2025-12-30',descricao:'<teste>'},
    {categoria:'Equipamentos',valor:50,pagamento:'2026-02-03',vencimento:'2026-01-30'},
    {categoria:'Comercial',valor:10,mensal:true,vencimento:'2026-02-10'}
  ]
};

test('despesas, investimentos e outros ajustes recompõem as saídas sem dupla contagem', () => {
  const ano = recorte(dados,0);
  assert.equal(ano.saidas,260.01);
  assert.equal(ano.diretos,350);
  assert.equal(ano.operacional,289.99);
  assert.equal(ano.resultado,239.99);
  assert.equal(ano.margem,'48,00%');
  assert.equal(ano.linhas.reduce((s,i)=>s+Math.round(i.valor*100),0),26001);
  assert.match(composicao(ano), /&lt;teste&gt;/);
});

test('filtro considera pagamentos pelo dia da baixa e pendências pelo vencimento', () => {
  const janeiro = recorte(dados,1);
  assert.equal(janeiro.operacionais,60.01);
  assert.equal(janeiro.investimentos,0);
  assert.equal(janeiro.pendente,0);
  const fevereiro = recorte(dados,2);
  assert.equal(fevereiro.recorrente,10);
  assert.equal(fevereiro.operacional,0);
  assert.equal(fevereiro.resultado,-50);
  assert.equal(fevereiro.margem,'—');
  assert.equal(recorte(dados,3).saidas,0);
});

test('ajuda fixa lançada por fechamento compõe as fixas sem virar parcela recorrente', () => {
  const entrada = {...dados,itens:dados.itens.map((item,i) => i === 0 ? {...item,despesaFixa:true,mensal:false} : item)};
  const ano = recorte(entrada,0);
  assert.equal(ano.fixasPagas,60.01);
  assert.equal(ano.recorrente,10);
  assert.equal(ano.saidas,recorte(dados,0).saidas);
  assert.equal(ano.resultado,recorte(dados,0).resultado);
});

test('resultado dos eventos exclui futuros e cancelados, sem descontar duas vezes os custos',()=>{
  const {resultadoV2,apresentar}=window.SaidasAgenda;
  const origem={analise:{auditoria:[
    {mes:1,caixaLiquidoAtual:1000},{mes:2,caixaLiquidoAtual:500},
    {mes:1,caixaLiquidoAtual:900,futuro:true},{mes:1,caixaLiquidoAtual:200,cancelado:true}
  ]}};
  const realizado=resultadoV2(origem,0);
  assert.equal(realizado.liquido,1500);
  assert.equal(resultadoV2(origem,1).liquido,1000);
  const html=apresentar(dados,0,realizado);
  assert.match(html,/110,01/);
  assert.match(html,/1\.439,99/);
  assert.match(html,/1\.389,99/);
  assert.match(html,/239,99/);
  assert.match(html,/Evolução mensal/);
  assert.match(html,/Pagamentos por categoria/);
  assert.match(apresentar(dados,1,null),/indisponível/);
});

test('apenas o painel clássico tem fluxo de caixa aberto antes das consultas da banda',()=>{
  const {apresentar}=window.SaidasAgenda;
  const html=apresentar(dados,0,null,true);
  assert.match(html,/<h3>Fluxo de caixa<\/h3>/);
  assert.doesNotMatch(html,/<summary>Fluxo de caixa/);
  assert.ok(html.indexOf('Resultado líquido') < html.indexOf('Despesas e investimentos'));
  assert.match(html,/<summary>Composição das saídas/);
  assert.match(apresentar(dados,0,null),/<summary>Fluxo de caixa/);
});
