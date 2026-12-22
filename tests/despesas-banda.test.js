const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function ambienteDespesasTeste() {
  const abas = {};
  function criar(nome) {
    const linhas = [];
    abas[nome] = {
      linhas,
      getLastRow: () => linhas.length,
      getLastColumn: () => linhas[0].length,
      getRange: () => ({ getValues: () => linhas }),
      appendRow: row => linhas.push(row)
    };
    return abas[nome];
  }
  const livro = criar('MOVIMENTACOES_FINANCEIRAS');
  livro.appendRow('ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO NOME_EVENTO DATA_MOVIMENTACAO VALOR FORMA_PAGAMENTO CONTRAPARTE ID_CONTRAPARTE LINK_COMPROVANTE OBSERVACOES PROCESSADO_POR TIMESTAMP INCLUIDO_EM_FECHAMENTO STATUS'.split(' '));
  const fechamentos = criar('FECHAMENTOS_COMISSAO');
  fechamentos.appendRow(['SNAPSHOT_FECHAMENTO']);
  const contexto = vm.createContext({
    Date, abas, livro, fechamentos,
    exigirPerfilProprietario_() {},
    normalizarData: v => v instanceof Date ? v : new Date(v+'T12:00:00'),
    Utilities: {formatDate: d => d.toLocaleDateString('sv-SE'), getUuid: () => 'encerramento'},
    SpreadsheetApp: {getActive: () => ({getSheetByName: nome => abas[nome], insertSheet: criar})},
    LockService: {getDocumentLock: () => ({waitLock(){},releaseLock(){}})},
    buscarVendedor: () => ({nome:'Teste'}),
    resolverProcessadoPorFinanceiro_: () => 'teste',
    appendRowComVerificacao_: (aba,row) => aba.appendRow(row),
    bvObrigacaoInvalidarCachesFinanceiros_() {}
  });
  for (const arquivo of ['dashboard-gestao-v2','dashboard-gestao-v2-inteligencia','despesas-banda']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',arquivo+'.js'),'utf8'),contexto);
  }
  return contexto;
}

const cadastro = {operacao:'criar', operationKey:crypto.randomUUID(), inicio:'2024-01-31', mensal:'1',
  categoria:'Produção', descricao:'Teste', beneficiario:'Equipe', valor:'42.25', vendedor:'10'};
const chave = cadastro.operationKey + ':2024-02';

test('consulta sem criação, fim do mês, repetição e encerramento', () => {
  const c = ambienteDespesasTeste();
  assert.equal(c.consultarBanda_('2024').itens.length,0);
  assert.equal(c.abas.DESPESAS_BANDA,undefined);
  c.alterarBanda_(cadastro);
  c.alterarBanda_(cadastro);
  assert.throws(()=>c.alterarBanda_({...cadastro,operationKey:crypto.randomUUID()}));
  assert.equal(c.consultarBanda_('2024').itens[1].vencimento,'2024-02-29');
  assert.equal(c.consultarBanda_('2025').itens[1].vencimento,'2025-02-28');
  c.alterarBanda_({operacao:'encerrar',chave});
  assert.equal(c.consultarBanda_('2024').itens.length,1);
  assert.equal(c.livro.linhas.length,1);
});

test('avulsa em outro ano, baixa repetida e caixa sem evento', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_({...cadastro,mensal:'0',vendedor:''});
  const baixa = {operacao:'pagar',chave:cadastro.operationKey+':2024-01',data:'2025-02-01'};
  c.alterarBanda_(baixa);
  c.alterarBanda_(baixa);
  assert.equal(c.livro.linhas.length,2);
  assert.equal(c.consultarBanda_('2024').itens.length,1);
  assert.equal(c.consultarBanda_('2024').fluxo[1].saidas,0);
  assert.equal(c.consultarBanda_('2025').fluxo[2].caixaLiquido,-42.25);
  assert.equal(c.livro.linhas[1][3],'');
  assert.throws(()=>c.alterarBanda_({...baixa,operacao:'encerrar'}));
});

test('pagamento conjunto usa a data da baixa e impede novo crédito ou segundo fechamento', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_(cadastro);
  const mov = c.livro.linhas;
  mov.push(['MOV','COMISSAO_GERADA','SAÍDA','E','Evento','2024-01-01',10,'','','','','','','','F','PROCESSADO']);
  assert.throws(()=>c.prepararFechamentoBanda_('11',chave,[],mov));
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[{tipo:'CREDITO',valor:42.25}],mov));
  const ajustes = [];
  c.prepararFechamentoBanda_('10',chave,ajustes,mov);
  assert.equal(ajustes[0].valor,42.25);
  c.fechamentos.appendRow([JSON.stringify({parcelaBanda:chave,idFechamento:'F',dataFechamento:'2024-02-20T12:00:00Z'})]);
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[],mov));
  c.alterarBanda_({operacao:'pagar',chave,data:'2024-02-21'});
  const fluxo = c.consultarBanda_('2024').fluxo;
  assert.equal(fluxo[1].saidas,0);
  assert.equal(fluxo[2].saidas,52.25);
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[],mov));
});

test('validação de valor, data e permissão no servidor', () => {
  const c = ambienteDespesasTeste();
  assert.throws(()=>c.alterarBanda_({...cadastro,valor:'0'}));
  assert.throws(()=>c.alterarBanda_({...cadastro,inicio:'2024-02-31'}));
  c.exigirPerfilProprietario_ = () => {throw Error('restrito')};
  assert.throws(()=>c.alterarBanda_(cadastro),/restrito/);
  assert.throws(()=>c.consultarBanda_('2024'),/restrito/);
});
