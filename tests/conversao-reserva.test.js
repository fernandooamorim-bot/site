const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const fs = require('node:fs');

function ambienteConversao(evento, movimentos = []) {
  const contexto = vm.createContext({
    exigirAcao(){}, Logger:{log(){}}, getUsuarioAtual:()=>({PERFIL:'Sócio'}),
    obterConfig:chave=>chave==='NF_PERCENTUAL'?10:5,
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>({
      getDataRange:()=>({getValues:()=>[[],...movimentos]})
    })})}
  });
  for(const arquivo of ['colunas-constantes','gestao-eventos-utils','gestao-eventos-edicao','gestao-eventos-financeiro']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',arquivo+'.js'),'utf8'),contexto);
  }
  contexto.buscarEvento = ()=>evento;
  contexto.buscarVendedor = id=>{assert.ok(id);return {comissaoPadrao:5}};
  return contexto;
}

test('reserva sem vendedor anterior pode simular uma conversão com comissão padrão',()=>{
  const c=ambienteConversao({tipo:'Reserva',valorTotal:0,idVendedor:'',comissaoTipo:'',comissaoValor:0});
  const r=c.validarAlteracoesEvento('TST',{converterReserva:'true',idVendedor:'V',valorTotal:'1200',valorBV:'0',comissaoTipo:'Padrão',temNF:'SIM'});
  assert.equal(r.sucesso,true);
  assert.equal(r.impactoFinanceiro.risco,'OK');
  assert.equal(r.impactoFinanceiro.comissaoAnterior,0);
  assert.equal(r.impactoFinanceiro.comissaoNova,54);
});

test('a revisão preserva o bloqueio quando há comissão gerada acima do permitido',()=>{
  const mov=[];mov[1]='COMISSAO_GERADA';mov[3]='TST';mov[6]=100;mov[15]='PROCESSADO';
  const c=ambienteConversao({tipo:'Evento',valorTotal:2000,idVendedor:'V',comissaoTipo:'Padrão',comissaoValor:5},[mov]);
  const r=c.validarAlteracoesEvento('TST',{valorTotal:'1200',valorBV:'0',comissaoTipo:'Padrão'});
  assert.equal(r.impactoFinanceiro.risco,'EXCESSO_GERADO');
  assert.equal(r.impactoFinanceiro.totalComissaoPaga,100);
});

test('NF da CONFIG na edição, com base anterior preservada e comissão conforme o salvamento', () => {
  const original = {tipo:'Evento', valorTotal:20000, valorBV:200, valorNF:1240, temNF:true,
    idVendedor:'V', comissaoTipo:'Padrão', comissaoValor:5, valorComissaoCalculado:928};
  const c = ambienteConversao(original);
  c.obterConfig = chave => chave === 'NF_PERCENTUAL' ? '7,0' : 5;
  const dados = {valorTotal:20000, valorBV:200, temNF:'SIM', comissaoTipo:'Padrão'};
  const resultado = c.validarAlteracoesEvento('TST',dados).impactoFinanceiro;
  assert.equal(resultado.nfAnterior,1240);
  assert.equal(resultado.baseAnterior,18560);
  assert.equal(resultado.comissaoAnterior,928);
  assert.equal(resultado.nfNova,1400);
  assert.equal(resultado.baseNova,18400);
  assert.equal(resultado.comissaoNova,920);
  const cadastro = c.calcularFinanceiroEvento({...dados, temNF:true, comissaoValor:5});
  assert.equal(cadastro.valorComissaoCalculado,resultado.comissaoNova);
  assert.equal(cadastro.valorNF,resultado.nfNova);
  const revisao = Object.fromEntries(new URLSearchParams({
    nfRevisada: resultado.nfNova, baseRevisada: resultado.baseNova, comissaoRevisada: resultado.comissaoNova
  }));
  assert.doesNotThrow(() => c.conferirValoresRevisados_(revisao,cadastro));
  assert.throws(() => c.conferirValoresRevisados_({...revisao,nfRevisada:'1230'},cadastro), /mudaram/);
  for (const [tipo, valor, esperado] of [['Padrão',5,920],['Percentual',8,1472],['Fixo',300,300],['Sem Comissão',0,0]]) {
    const alteracao = {...dados,comissaoTipo:tipo, comissaoValor:valor};
    c.getUsuarioAtual = () => ({PERFIL:'Proprietário'});
    const previa = c.validarAlteracoesEvento('TST',alteracao).impactoFinanceiro;
    const salvar = c.calcularEdicaoFinanceira_(alteracao,[],c.getUsuarioAtual());
    assert.equal(previa.comissaoNova,esperado);
    assert.equal(salvar.valorComissaoCalculado,esperado);
  }
  assert.equal(c.validarAlteracoesEvento('TST',{...dados,temNF:'NÃO'}).impactoFinanceiro.comissaoNova,990);
  c.obterConfig = () => null;
  assert.throws(() => c.validarAlteracoesEvento('TST',dados), /percentual da nota fiscal/);
});
