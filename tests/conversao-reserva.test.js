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
