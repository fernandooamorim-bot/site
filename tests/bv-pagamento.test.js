const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function montarCenarioBV(perfil, entradas = []) {
  const cabecalho = 'ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO NOME_EVENTO DATA_MOVIMENTACAO VALOR FORMA_PAGAMENTO CONTRAPARTE ID_CONTRAPARTE LINK_COMPROVANTE OBSERVACOES PROCESSADO_POR TIMESTAMP INCLUIDO_EM_FECHAMENTO STATUS'.split(' ');
  const mov = (tipo, valor, status, id='TST') => ['M',tipo,'',id,'','',valor,'','','','','Ordem original','','','',status];
  const livro = [cabecalho, mov('BV_EVENTO',100,'PENDENTE'), ...entradas.map(e=>mov(...e))];
  const dados = [Array(45).fill(''),Array(45).fill('')];
  const c = vm.createContext({Date,exigirAcao(){},exigirPerfilProprietario_(){
    if (perfil !== 'Proprietário') throw Error('FORBIDDEN_ACTION');
  },normalizarData:()=>new Date(2026,0,1),obterNomeEventoExibicao_:()=> 'Teste',
  Utilities:{formatDate:()=> '01/01/2026'},Session:{getScriptTimeZone:()=> 'America/Fortaleza'},
  LockService:{getDocumentLock:()=>({tryLock:()=>true,releaseLock(){}})},
  resolverProcessadoPorFinanceiro_:()=>perfil, registrarLog(){},bvObrigacaoInvalidarCachesFinanceiros_(){},
  setValueComVerificacao_:(aba,i,j,v)=>{aba.rows[i-1][j-1]=v;},
  SpreadsheetApp:{getActive:()=>({getSheetByName:n=>{
    const rows = n==='EVENTOS' ? dados : livro;
    return {rows,getDataRange:()=>({getValues:()=>rows.map(r=>r.slice())})};
  }})}});
  for(const f of ['colunas-constantes','gestao-eventos-utils','gestao-eventos-financeiro','bv-obrigacao']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),c);
  }
  c.setValueComVerificacao_ = (aba,i,j,v)=>{aba.rows[i-1][j-1]=v;};
  c.resolverProcessadoPorFinanceiro_ = ()=>perfil;
  c.registrarLog = ()=>{};
  const col = vm.runInContext('COL',c);
  for(const [key,i] of Object.entries(col)) if(Number.isInteger(i)) dados[0][i]=key;
  for(const [key,v] of Object.entries({ID_EVENTO:'TST',TIPO_REGISTRO:'Evento',STATUS_GERAL:'ATIVO',DATA_EVENTO:new Date(2027,1,1),VALOR_TOTAL:500,VALOR_RECEBIDO:500,VALOR_BV:100,STATUS_BV:'PENDENTE'})) dados[1][col[key]]=v;
  const ler = ()=>c.lerSaudeFinanceiraEvento_('TST',dados,livro,c.agruparMovimentacoesFinanceirasPorEvento_(livro));
  const pagar = meta=>c.registrarBVEvento('TST',{origemProcessamento:'CENTRAL_SAIDAS',...meta});
  return {c,ler,pagar,livro,dados,col};
}

const antecipacao = {anteciparBV:'TRUE',justificativaBV:'Acordo de antecipação autorizado'};
test('saldo zero, estorno total e entrada de outro evento bloqueiam ambas as rotas',()=>{
  for(const entradas of [[],[['RECEBIMENTO_CLIENTE',50,'PROCESSADO'],['ESTORNO_RECEBIMENTO',50,'PROCESSADO']],
    [['RECEBIMENTO_CLIENTE',90,'CANCELADO'],['RECEBIMENTO_CLIENTE',20,'PENDENTE'],['RECEBIMENTO_CLIENTE',1,'PROCESSADO','OUTRO']]]){
    const {c,ler,pagar,livro}=montarCenarioBV('Proprietário',entradas);
    const resultado=ler();
    assert.equal(resultado.custos.bv.situacao,'AGUARDANDO_RECEBIMENTO');
    assert.equal(resultado.acoes.podePagarBV,false);
    assert.ok(resultado.alertas.includes('BV_AGUARDANDO_RECEBIMENTO'));
    assert.equal(c.alertaEhSomenteInformativo_('BV_AGUARDANDO_RECEBIMENTO'),true);
    assert.equal(c.buscarResumoFinanceiroEvento('TST').situacaoBV,'AGUARDANDO_RECEBIMENTO');
    assert.throws(()=>pagar({}),/BV_SEM_RECEBIMENTO/);
    assert.throws(()=>pagar({...antecipacao,autoFiscalizacao:'TRUE',origemProcessamento:'FISCALIZACAO'}),/BV_SEM_RECEBIMENTO/);
    assert.equal(livro[1][15],'PENDENTE');
  }
});
test('antecipação só pelo proprietário, com justificativa na mesma ordem e uma única baixa',()=>{
  const socio=montarCenarioBV('Administrador');
  assert.throws(()=>socio.pagar({...antecipacao,perfil:'Proprietário'}),/FORBIDDEN_ACTION/);
  const {pagar,livro,ler}=montarCenarioBV('Proprietário',[['RECEBIMENTO_CLIENTE',100,'PROCESSADO']]);
  for(const motivo of ['','     ','abc','a'.repeat(501)]) assert.throws(()=>pagar({...antecipacao,justificativaBV:motivo}),/BV_JUSTIFICATIVA/);
  assert.equal(pagar(antecipacao).sucesso,true);
  assert.equal(livro.length,3);
  assert.match(livro[1][11],/Ordem original.*BV_ANTECIPADO.*Acordo de antecipação.*BV_BAIXADO/);
  assert.equal(ler().custos.bv.situacao,'PAGO');
  assert.throws(()=>pagar(antecipacao),/já processado/);
});
test('entrada líquida menor ou igual ao BV bloqueia ambas as rotas, inclusive após estorno',()=>{
  for(const entradas of [
    [['RECEBIMENTO_CLIENTE',99.99,'PROCESSADO']],
    [['RECEBIMENTO_CLIENTE',100,'PROCESSADO']],
    [['RECEBIMENTO_CLIENTE',150,'PROCESSADO'],['ESTORNO_RECEBIMENTO',50,'PROCESSADO']]
  ]){
    const {c,ler,pagar,livro}=montarCenarioBV('Administrador',entradas);
    assert.equal(ler().acoes.podePagarBV,false);
    assert.equal(c.buscarResumoFinanceiroEvento('TST').situacaoBV,'AGUARDANDO_RECEBIMENTO');
    assert.throws(()=>pagar({}),/BV_SEM_RECEBIMENTO/);
    assert.throws(()=>pagar({autoFiscalizacao:'TRUE',origemProcessamento:'FISCALIZACAO'}),/BV_SEM_RECEBIMENTO/);
    assert.equal(livro[1][15],'PENDENTE');
  }
});
test('um centavo acima do BV libera a baixa integral, descontando estornos',()=>{
  const entradas = [['RECEBIMENTO_CLIENTE',150.01,'PROCESSADO'],['ESTORNO_RECEBIMENTO',50,'PROCESSADO']];
  const {ler,pagar,livro}=montarCenarioBV('Administrador',entradas);
  assert.throws(()=>montarCenarioBV('Proprietário',entradas).pagar(antecipacao),/BV_RECEBIMENTO_ALTERADO/);
  assert.equal(ler().acoes.podePagarBV,true);
  assert.equal(ler().custos.bv.situacao,'LIBERADO');
  assert.throws(()=>pagar({valor:50}),/DIVERGENTE/);
  assert.equal(pagar({valor:100}).sucesso,true);
  assert.equal(livro[1][15],'PROCESSADO');
});
test('ordens inconsistentes e eventos cancelados não permitem antecipação',()=>{
  const {dados,col,livro,pagar,ler}=montarCenarioBV('Proprietário');
  livro.push(livro[1].slice());
  assert.equal(ler().custos.bv.situacao,'CONFERIR');
  assert.throws(()=>pagar(antecipacao),/INCONSISTENTE/);
  livro.pop();
  dados[1][col.STATUS_GERAL]='CANCELADO';
  assert.throws(()=>pagar(antecipacao),/ativos/);
});
