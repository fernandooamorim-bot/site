const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const backendDir = fs.existsSync('BACKEND') ? 'BACKEND' : '.';
const EH = ['ID_EVENTO','TIPO_REGISTRO','DATA_EVENTO','VALOR_TOTAL','VALOR_RECEBIDO','ID_VENDEDOR','NOME_VENDEDOR','COMISSAO_TIPO','COMISSAO_VALOR','VALOR_COMISSAO_CALCULADO','STATUS_GERAL','TIPO_EVENTO','NOME_CONTRATANTE','NOME_EVENTO'];
const MH = ['ID_MOVIMENTACAO','TIPO_MOVIMENTACAO','NATUREZA','ID_EVENTO','NOME_EVENTO','DATA_MOVIMENTACAO','VALOR','FORMA_PAGAMENTO','CONTRAPARTE','ID_CONTRAPARTE','LINK_COMPROVANTE','OBSERVACOES','PROCESSADO_POR','TIMESTAMP','INCLUIDO_EM_FECHAMENTO','STATUS'];
function load() {
  const ctx = vm.createContext({console,Date,Number,String,Object,Array,Math,JSON,Set});
  for (const file of ['colunas-constantes','cancelamento-financeiro','gestao-eventos-edicao','gestao-eventos-financeiro','dashboard-gestao-v2-inteligencia','dashboard-gestao-v2']) {
    vm.runInContext(fs.readFileSync(`${backendDir}/${file}.js`,'utf8'),ctx);
  }
  return ctx;
}
function mov(id,tipo,valor,status='PROCESSADO',obs='') {
  return [id,tipo,tipo==='RECEBIMENTO_CLIENTE'?'ENTRADA':'SAIDA','EV-1','','27/11/2026',valor,'','','','',''+obs,'','','',status];
}
const livro = () => [MH,mov('MOV-20261127-001','RECEBIMENTO_CLIENTE',4950),mov('MOV-20261127-002','COMISSAO_GERADA',395),mov('MOV-20261127-003','BV_EVENTO',1000)];

for (const reembolso of [0,2000,4950]) {
  test(`cancelado: resultado real com reembolso ${reembolso}, sem ressuscitar contrato ou estimativa`,()=>{
    const c=load(), m=livro();
    if(reembolso) m.push(mov('MOV-20261127-004','ESTORNO_RECEBIMENTO',reembolso,'PROCESSADO','Estorno de MOV-20261127-001'));
    m.push(mov('MOV-20261127-005','BV_EVENTO',1000,'CANCELADO'));
    const antes=JSON.stringify(m);
    const p=c.planejarCancelamentoFinanceiro_(m,'EV-1');
    assert.equal(p.retido,4950-reembolso); assert.equal(p.resultado,3555-reembolso);
    const eventos=[EH,['EV-1','Evento','28/11/2026',16500,4950,'2','Vendedor','Padrão',10,1550,'CANCELADO','Casamento','Cliente','Cancelado']];
    const d=c.construirDashboardGestaoV2_(eventos,m,{ano:2026,agora:'2026-11-27'});
    assert.equal(d.totais.resultadoCaixa,3555-reembolso);
    assert.equal(d.totais.eventos,0); assert.equal(d.totais.aReceber,0);
    assert.equal(d.totais.contratado,0); assert.equal(d.totais.comissaoAPagar,0);
    assert.equal(d.inteligencia.resumo.caixaLiquidoAtual,3555-reembolso);
    assert.equal(d.inteligencia.resumo.contratoLiquidoProjetado,3555-reembolso);
    assert.equal(d.inteligencia.resumo.folhaEstimada,0);
    assert.equal(d.inteligencia.resumo.futuros,0);
    assert.equal(d.inteligencia.resumo.realizados,0);
    assert.equal(d.inteligencia.mensalEconomico[10].eventos,0);
    assert.equal(JSON.stringify(m),antes);
    c.exigirAcao=()=>{}; c.obterConfig=()=>60;
    c.normalizarData=v=>{if(v instanceof Date)return v; const [d,m,y]=String(v).split('/').map(Number);return new Date(y,m-1,d);};
    c.CacheService={getScriptCache:()=>({get:()=>null,put:()=>{}})};
    c.SpreadsheetApp={getActiveSpreadsheet:()=>({getSheetByName:n=>({getDataRange:()=>({getValues:()=>n==='EVENTOS'?eventos:m})})})};
    const antigo=c.obterDashboardGestao({ano:2026,forceRefresh:true});
    assert.equal(antigo.visaoMensal.liquidoEvento[10].valor,3555-reembolso);
    assert.equal(antigo.visaoMensal.contratado[10].pendente,0);
    assert.equal(antigo.resumo.eventos.total,0);
    assert.equal(antigo.resumo.financeiro.contrato,0);
  });
}
test('estornos acumulados não ultrapassam saldo original e ignoram cancelados',()=>{
  const c=load(), m=livro();
  m.push(mov('MOV-20261127-004','ESTORNO_RECEBIMENTO',2000,'PROCESSADO','Estorno de MOV-20261127-001'));
  m.push(mov('MOV-20261127-005','ESTORNO_RECEBIMENTO',1000,'CANCELADO','Estorno de MOV-20261127-001'));
  assert.equal(c.validarSaldoEstorno_(m,'MOV-20261127-001',2950),2950);
  for(const v of [2950.01,NaN,Infinity,-1,0,0.001]) assert.throws(()=>c.validarSaldoEstorno_(m,'MOV-20261127-001',v));
});

function ambiente(perfil='Proprietário') {
  const c=load(), COL=vm.runInContext('COL',c), row=Array(45).fill('');
  for(const [key,val] of Object.entries({ID_EVENTO:'EV-1',TIPO_REGISTRO:'Evento',STATUS_GERAL:'ATIVO',VALOR_TOTAL:16500,VALOR_RECEBIDO:4950,VALOR_PENDENTE:11550,VALOR_COMISSAO_CALCULADO:1550,VALOR_COMISSAO_PAGO:395}))row[COL[key]]=val;
  const movimentos=livro(); let writes=0,locks=0;
  const evt={getDataRange:()=>({getValues:()=>[Array(45).fill(''),row.slice()]}),getRange:()=>({setValues:r=>{writes++;row.splice(0,row.length,...r[0]);}})};
  c.exigirAcao=()=>{};c.getUsuarioAtual=()=>({PERFIL:perfil,email:'owner@example.test'});
  c.normalizarPerfilComissaoEdicao_=p=>p.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  c.linhaEhCompromissoPessoal_=()=>false;
  c.SpreadsheetApp={getActive:()=>({getSheetByName:n=>n==='EVENTOS'?evt:{getDataRange:()=>({getValues:()=>movimentos})}})};
  c.LockService={getDocumentLock:()=>({tryLock:()=>{locks++;return true;},releaseLock:()=>{locks--;}})};
  c.Utilities={formatDate:()=> '27/11/2026 12:00:00'};c.Session={getScriptTimeZone:()=> 'America/Fortaleza'};
  c.registrarLog=()=>{};
  return {c,COL,row,movimentos,writes:()=>writes,locks:()=>locks};
}
test('cancelamento financeiro exige proprietário e confirmação atual, preserva livro e é idempotente',()=>{
  const a=ambiente(); const antes=JSON.stringify(a.movimentos);
  const preview=a.c.cancelarEvento('EV-1','Desistência',{});
  assert.equal(preview.requerConfirmacaoFinanceira,true);assert.equal(a.writes(),0);
  const res=a.c.cancelarEvento('EV-1','Desistência',{confirmacaoFinanceira:preview.plano.confirmacao});
  assert.equal(res.sucesso,true); assert.equal(a.row[a.COL.STATUS_GERAL],'CANCELADO');
  assert.equal(a.row[a.COL.VALOR_TOTAL],16500);assert.equal(a.row[a.COL.VALOR_PENDENTE],0);
  assert.equal(a.row[a.COL.VALOR_COMISSAO_CALCULADO],395); assert.equal(a.row[a.COL.STATUS_COMISSAO],'QUITADO');
  assert.equal(JSON.stringify(a.movimentos),antes);
  assert.equal(a.c.cancelarEvento('EV-1','Desistência',{}).jaCancelado,true);
  assert.equal(a.writes(),1);assert.equal(a.locks(),0);
  const b=ambiente('Administrador'); assert.equal(b.c.cancelarEvento('EV-1','Desistência',{}).sucesso,false);assert.equal(b.writes(),0);
});
test('mudança concorrente exige nova confirmação e pendência impede baixa presumida',()=>{
  const a=ambiente(); const p=a.c.cancelarEvento('EV-1','Motivo',{});
  a.movimentos.push(mov('MOV-20261127-006','ESTORNO_RECEBIMENTO',50));
  assert.equal(a.c.cancelarEvento('EV-1','Motivo',{confirmacaoFinanceira:p.plano.confirmacao}).requerConfirmacaoFinanceira,true);
  a.movimentos.push(mov('MOV-20261127-007','COMISSAO_GERADA',50,'PENDENTE'));
  assert.match(a.c.cancelarEvento('EV-1','Motivo',{}).mensagem,/pendentes/);assert.equal(a.writes(),0);
});

test('reembolso de cancelado atualiza saldo líquido sem reabrir cobrança nem descontar comissão',()=>{
  const c=load(), C=vm.runInContext('COL',c), h=Array(45).fill('');
  Object.entries(C).forEach(([k,v])=>{if(Number.isInteger(v)&&v<45)h[v]=k;});
  const r=Array(45).fill('');
  for(const [k,v] of Object.entries({ID_EVENTO:'EV-1',TIPO_REGISTRO:'Evento',STATUS_GERAL:'CANCELADO',VALOR_TOTAL:16500,VALOR_RECEBIDO:4950,VALOR_PENDENTE:0,COMISSAO_TIPO:'Fixo',COMISSAO_VALOR:395,VALOR_COMISSAO_CALCULADO:395,VALOR_COMISSAO_PAGO:395,ID_VENDEDOR:'2'}))r[C[k]]=v;
  const m=livro();m[2][9]='2';m[2][11]='Ref: MOV-20261127-001';
  const ev=[h,r];
  const sheet=data=>({getLastRow:()=>data.length,getLastColumn:()=>data[0].length,getDataRange:()=>({getValues:()=>data.map(r=>r.slice())}),getRange:(row,col,n=1,w=1)=>({getValues:()=>data.slice(row-1,row-1+n).map(r=>r.slice(col-1,col-1+w)),setValue:v=>{data[row-1][col-1]=v;}})});
  const shMov=sheet(m),shEvt=sheet(ev);
  c.SpreadsheetApp={getActive:()=>({getSheetByName:n=>n==='EVENTOS'?shEvt:shMov})};
  c.exigirAcao=()=>{};c.getUsuarioAtual=()=>({PERFIL:'Proprietário'});
  c.normalizarPerfilComissaoEdicao_=()=> 'proprietario';c.resolverProcessadoPorFinanceiro_=()=> 'TESTE';
  c.LockService={getDocumentLock:()=>({tryLock:()=>true,releaseLock:()=>{}})};
  let seq=4;c.gerarIDMovimentacao=()=>`MOV-20261127-00${seq++}`;
  c.normalizarData=x=>x;c.appendRowComVerificacao_=(_,row)=>m.push(row);
  assert.equal(c.estornarRecebimento('MOV-20261127-001',2000,'Devolução acordada','operation-0001').sucesso,true);
  assert.equal(c.estornarRecebimento('MOV-20261127-001',2000,'Devolução acordada','operation-0001').jaRegistrado,true);
  assert.equal(m.filter(row=>row[1]==='ESTORNO_RECEBIMENTO').length,1);
  assert.throws(()=>c.estornarRecebimento('MOV-20261127-001',2001,'Outro','operation-0001'),/outra operação/);
  assert.equal(r[C.VALOR_RECEBIDO],2950);assert.equal(r[C.VALOR_PENDENTE],0);
  assert.equal(r[C.STATUS_RECEBIMENTO],'CANCELADO');assert.equal(r[C.VALOR_COMISSAO_PAGO],395);
  assert.equal(c.calcularAjustesComissaoPorEstorno('2').length,0);
  assert.throws(()=>c.estornarRecebimento('MOV-20261127-001',3000,'Excesso'),/saldo disponível/);
  assert.equal(c.estornarRecebimento('MOV-20261127-001',2950,'Restante').sucesso,true);
  assert.equal(r[C.VALOR_RECEBIDO],0);assert.equal(r[C.VALOR_PENDENTE],0);
  assert.equal(r[C.VALOR_COMISSAO_CALCULADO],395);assert.equal(r[C.VALOR_TOTAL],16500);
  const resumo=c.buscarResumoFinanceiroEvento('EV-1');
  assert.equal(resumo.valorPendente,0);assert.equal(resumo.statusRecebimento,'CANCELADO');
});
