const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = fs.existsSync('BACKEND') ? 'BACKEND/' : '';
function calculate(refund = 0, onlyCanceled = false) {
  const c = vm.createContext({Date, Number, String, Object, Array, Math, JSON, Set});
  for (const f of ['dashboard-gestao-v2', 'dashboard-gestao-v2-inteligencia']) vm.runInContext(fs.readFileSync(root + f + '.js', 'utf8'), c);
  const events = [['ID_EVENTO','TIPO_REGISTRO','DATA_EVENTO','VALOR_TOTAL','STATUS_GERAL','PROJETO','TIPO_EVENTO'],
    ['C','Evento','28/11/2026',16500,'CANCELADO','Completa','Casamento']];
  if (!onlyCanceled) events.push(['A','Evento','01/11/2026',100000,'ATIVO','Completa','Casamento']);
  const movements = [['ID_EVENTO','TIPO_MOVIMENTACAO','STATUS','VALOR'],
    ['C','RECEBIMENTO_CLIENTE','PROCESSADO',4950],['C','COMISSAO_GERADA','PROCESSADO',395],['C','BV_EVENTO','PROCESSADO',1000],
    ['C','BV_EVENTO','CANCELADO',1000],['C','ESTORNO_RECEBIMENTO','PROCESSADO',refund]];
  if (!onlyCanceled) movements.push(['A','RECEBIMENTO_CLIENTE','PROCESSADO',100000],['A','FOLHA_EVENTO','PROCESSADO',60000]);
  return c.dashboardV2ConstruirInteligencia_(events,movements,{ano:2026,hoje:'2026-11-28'});
}
for (const refund of [0,2000,4950]) test(`margem usa receita líquida de retenção; estorno ${refund}`, () => {
  const d = calculate(refund), revenue = 104950-refund, profit = 43555-refund;
  const margin = Number((profit/revenue*100).toFixed(1));
  assert.equal(d.resumo.receitaProjetada,revenue);
  assert.equal(d.resumo.contratoLiquidoProjetado,profit);
  assert.equal(d.resumo.caixaLiquidoAtual,profit);
  assert.equal(d.resumo.margemProjetada,margin);
  assert.equal(d.rankings.projetos[0].margemProjetada,margin);
  assert.equal(d.comparativoAnual.anos[0].margemProjetada,margin);
  assert.equal(d.comparativoAnual.anos[0].ticketMedio,100000);
  assert.equal(d.resumo.eventos,1);
  const canceled = d.auditoria.find(r=>r.cancelado);
  assert.equal(canceled.receitaProjetada,4950-refund);
  assert.equal(canceled.margemProjetada,refund===4950?null:Number(((3555-refund)/(4950-refund)*100).toFixed(1)));
});
test('recorte somente cancelados e receita zero não divide por zero', () => {
  assert.equal(calculate(0,true).resumo.margemProjetada,71.8);
  const d=calculate(4950,true);
  assert.equal(d.resumo.margemProjetada,null);
  assert.equal(d.resumo.contratoLiquidoProjetado,-1395);
});
test('filtro mensal da interface usa a mesma receita e preserva contagem comercial', () => {
  if (!fs.existsSync('FRONTEND')) return;
  const source=fs.readFileSync('FRONTEND/dashboard-v2-inteligencia.js','utf8');
  const c=vm.createContext({lastContext:{month:11},num:v=>Number(v)||0});
  vm.runInContext(source.slice(source.indexOf('  function selectMonth('),source.indexOf('  function activateTab(')),c);
  const d=calculate();
  const s=c.scopedSummary(d);
  assert.equal(s.receitaProjetada,104950);
  assert.equal(s.eventos,1);
  assert.ok(Math.abs(s.margemProjetada-43555/104950*100)<1e-9);
});
