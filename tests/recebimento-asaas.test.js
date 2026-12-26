const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('aviso e reconciliação usam a mesma referência e data, inclusive no livro A:P', () => {
  const livro = ['ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO NOME_EVENTO DATA_MOVIMENTACAO VALOR FORMA_PAGAMENTO CONTRAPARTE ID_CONTRAPARTE LINK_COMPROVANTE OBSERVACOES PROCESSADO_POR TIMESTAMP INCLUIDO_EM_FECHAMENTO STATUS'.split(' ')];
  const sheet = {
    getLastRow: () => livro.length,
    getLastColumn: () => livro[0].length,
    getRange: () => ({getValues: () => livro})
  };
  const active = () => ({getSheetByName: () => sheet});
  const c = vm.createContext({Date, SpreadsheetApp: {getActive:active,getActiveSpreadsheet:active}, exigirAcao(){}});
  for (const file of ['gestao-eventos-utils','gestao-eventos-financeiro','integracao-asaas','pix-asaas-module']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file+'.js'),'utf8'),c);
  }
  c.LockService = {getScriptLock:()=>({waitLock(){},releaseLock(){}})};
  c.executarComLockFinanceiro_ = (_, fn) => fn();
  c.executarComoSistemaAsaas_ = c.executarComoSistemaWebhookAsaas_ = fn => fn();
  c.resolverProcessadoPorFinanceiro_ = () => 'sistema';
  c.buscarEvento = () => ({idContratante:'1',statusGeral:'ATIVO'});
  c.buscarNomePorId = () => 'Contratante de teste';
  c.buscarNomeEventoPorID = () => 'Evento fictício';
  c.gerarIDMovimentacao = () => 'MOV-TESTE';
  c.appendRowComVerificacao_ = (_, row) => livro.push(row);
  c.gerarComissaoAutomatica = c.atualizarResumoFinanceiroEvento = c.atualizarStatusPagamentoEventoAsaas_ = () => {};
  c.Utilities = {getUuid:()=> 'teste'};
  const pagamento = {idEvento:'TST',valor:500,referencia:'pay_123',dataRecebimento:c.dataRecebimentoAsaas_({paymentDate:'2026-12-31'})};
  assert.throws(() => c.dataRecebimentoAsaas_({confirmedDate:'2026-12-31'}), /data/);
  assert.throws(() => c.dataRecebimentoAsaas_({paymentDate:'2027-02-29'}), /data/);
  assert.throws(() => c.registrarRecebimentoAsaasViaSistema_({...pagamento,dataRecebimento:''}), /data/);
  c.registrarRecebimentoAutomaticoAsaas_(pagamento);
  assert.equal(livro[1][5].getFullYear(),2026);
  assert.equal(livro[1][5].getDate(),31);
  assert.equal(livro[1][7],'PIX');
  assert.equal(livro[1][14],'');
  assert.equal(c.isTransactionProcessedAsaas_('pay_123'),true);
  assert.throws(() => c.registrarRecebimentoAsaasViaSistema_(pagamento), /REFERENCIA_DUPLICADA/);
  assert.equal(livro.length,2);
  const legado = livro[1].slice();
  legado[11] = '';
  legado[14] = 'pay_456';
  livro.push(legado);
  assert.equal(c.movimentoComReferenciaExisteAsaas_('pay_456'),true);
  assert.equal(c.movimentoComReferenciaExisteAsaas_('pay_45'),false);
});
