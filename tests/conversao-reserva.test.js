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

test('edição de evento antigo grava o primeiro título sem alterar contratante ou financeiro bloqueado', () => {
  const c = ambienteConversao({});
  const col = vm.runInContext('COL', c);
  const linha = Array(45).fill('');
  linha[col.ID_EVENTO] = 'E1';
  linha[col.TIPO_REGISTRO] = 'Evento';
  linha[col.DATA_EVENTO] = '15/01/2026';
  linha[col.TIPO_EVENTO] = 'Casamento';
  linha[col.HORA_INICIO] = '19:00';
  linha[col.DURACAO] = 120;
  linha[col.ID_CONTRATANTE] = 'C1';
  linha[col.NOME_CONTRATANTE] = 'Contratante';
  linha[col.VALOR_TOTAL] = 12000;
  linha[col.VALOR_RECEBIDO] = 12000;
  linha[col.VALOR_COMISSAO_PAGO] = 1200;
  linha[col.STATUS_COMISSAO] = 'QUITADO';
  const sheet = {
    getMaxColumns: () => 45,
    getDataRange: () => ({getValues: () => [[], linha.slice()]}),
    getRange: (row) => row === 1 ? {getValue: () => 'NOME_EVENTO'} :
      {setValues: ([salva]) => { linha.splice(0, linha.length, ...salva); }}
  };
  c.SpreadsheetApp.getActive = () => ({getSheetByName: () => sheet});
  c.requireUserByEmail = () => ({PERFIL: 'Proprietário'});
  c.linhaEhCompromissoPessoal_ = () => false;
  c.validarTipoCompromissoPessoalParaUsuario_ = () => false;
  c.verificarPermissaoEdicaoFinanceira = () => ({permitido: false});
  c.buscarNomePorId = () => 'Contratante';
  c.registrarLog = () => {};
  const dados = {tipoEvento: 'Casamento', duracao: 120, idContratante: 'C1', nomeContratante: 'Contratante'};
  const ler = () => c.buscarEventoParaEdicao('E1', 'teste@example.test').evento;
  const salvar = nomeEvento => c.salvarEdicaoEvento('E1', {...dados, nomeEvento}, 'teste@example.test');
  assert.equal(ler().nomeEvento, 'Contratante');
  assert.equal(salvar('').sucesso, true);
  assert.equal(ler().nomeEventoProprio, '');
  const resultado = salvar('Ana e Bruno');
  assert.equal(resultado.sucesso, true, resultado.mensagem);
  assert.equal(resultado.alteracoes.map(a => a.campo).join(), 'nomeEvento');
  assert.equal(ler().nomeEvento, 'Casamento - Ana e Bruno');
  assert.equal(ler().nomeContratanteAtual, 'Contratante');
  assert.equal(linha[col.VALOR_RECEBIDO], 12000);
  assert.equal(linha[col.VALOR_COMISSAO_PAGO], 1200);
  assert.equal(salvar('').sucesso, false);
  assert.equal(ler().nomeEventoProprio, 'Ana e Bruno');
});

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

test('referências de edição tratam motivos ausentes e preservam configurações válidas', () => {
  const c = ambienteConversao({});
  c.obterConfigPublica = chave => chave === 'REUNIAO_MOTIVOS_PADRAO' ? null : 'Pré-Reserva;Em negociação';
  c.listarVendedores = () => [{id:1,nome:'Vendedor'}];
  c.listarCerimonialistas = () => { throw new Error('Aba indisponível'); };
  const dados = c.carregarReferenciasEdicao_('teste');
  assert.equal(dados.motivosReuniao,'');
  assert.equal(dados.motivosReserva,'Pré-Reserva;Em negociação');
  assert.equal(dados.vendedores.length,1);
  assert.equal(dados.cerimonialistas,null);
});
