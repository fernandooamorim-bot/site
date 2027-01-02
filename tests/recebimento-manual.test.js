const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function cenario() {
  const livro = ['ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO NOME_EVENTO DATA_MOVIMENTACAO VALOR FORMA_PAGAMENTO CONTRAPARTE ID_CONTRAPARTE LINK_COMPROVANTE OBSERVACOES PROCESSADO_POR TIMESTAMP INCLUIDO_EM_FECHAMENTO STATUS'.split(' ')];
  const sheet = {
    getLastRow: () => livro.length, getLastColumn: () => 16,
    getRange: () => ({ getValues: () => livro })
  };
  const cache = new Map();
  const lock = {tryLock: () => true, releaseLock() {}};
  const c = vm.createContext({
    Date, exigirAcao() {}, SpreadsheetApp: { getActive: () => ({getSheetByName: () => sheet}) },
    LockService: {getDocumentLock: () => lock, getScriptLock: () => lock},
    CacheService: {getScriptCache: () => ({get: k => cache.get(k), put: (k,v) => cache.set(k,v), remove: k => cache.delete(k)})},
    Utilities: {
      formatDate: (d, timeZone) => d.toLocaleDateString('sv-SE', {timeZone}),
      getUuid: () => 'teste', DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeDigest: (_, value) => Array.from(require('node:crypto').createHash('sha256').update(value).digest())
    }
  });
  for (const nome of ['gestao-eventos-utils','gestao-eventos-financeiro','despesas-banda','recebimento-manual']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',nome+'.js'),'utf8'),c);
  }
  const api = fs.readFileSync(path.join(__dirname,'..','api-auth.js'),'utf8');
  vm.runInContext(api.slice(api.indexOf('function executarComIdempotenciaFinanceira_'),api.indexOf('function verificarUsuario(')),c);
  c.buscarEvento = () => ({idContratante:'1', idVendedor:'2', valorTotal:10000, comissaoTipo:'Fixo', comissaoValor:1000, valorComissaoCalculado:1000});
  c.buscarVendedor = () => ({nome:'Vendedor fictício'});
  c.buscarNomePorId = () => 'Contratante fictício';
  c.buscarNomeEventoPorID = () => 'Evento fictício';
  c.gerarIDMovimentacao = () => 'MOV-20270102-' + String(livro.length).padStart(3,'0');
  c.appendRowComVerificacao_ = (_, row) => livro.push(row);
  c.atualizarResumoFinanceiroEvento = () => {};
  const registrar = (dados = {}) => {
    const params = {idEvento:'E1', valor:500, formaPagamento:'PIX', dataRecebimento:'2025-12-30', ...dados};
    return c.executarComIdempotenciaFinanceira_({action:'apiRegistrarRecebimento', email:'teste@example.invalid', params}, () => c.apiRegistrarRecebimento(params));
  };
  return { livro, registrar, c };
}

test('data efetiva confirmada, registro real e comissão proporcional com repetição da chave', () => {
  const { livro, registrar, c } = cenario();
  assert.equal(registrar().codigo, 'CONFIRMAR_DATA');
  assert.throws(() => registrar({dataRecebimento:'2025-02-29'}), /data/);
  assert.throws(() => registrar({dataRecebimento:'2099-01-01'}), /futura/);
  assert.equal(livro.length, 1);
  const dados = {dataConfirmada:'2025-12-30', operationKey:'TESTE-01'};
  const original = registrar(dados);
  assert.equal(registrar(dados).idRecebimento,original.idRecebimento);
  assert.equal(livro.length,3);
  assert.equal(c.dataBanda_(livro[1][5]),'2025-12-30');
  assert.equal(c.dataBanda_(livro[2][5]),'2025-12-30');
  assert.equal(c.dataBanda_(livro[1][13]),c.dataBanda_(new Date()));
  assert.equal(livro[2][6],50);
});

test('consulta todo o histórico, exige nova confirmação se outra entrada surgiu e respeita estornos', () => {
  const { livro, registrar } = cenario();
  const dados = {dataConfirmada:'2025-12-30'};
  const original = registrar(dados);
  for (let i=1; i<=6; i++) registrar({...dados, dataRecebimento:'2025-12-31', dataConfirmada:'2025-12-31', valor:100+i});
  const aviso = registrar(dados);
  assert.equal(aviso.codigo,'POSSIVEL_DUPLICIDADE');
  assert.deepEqual(Array.from(aviso.ids),[original.idRecebimento]);
  const confirmado = {...dados, duplicidadesConfirmadas:JSON.stringify(aviso.ids)};
  const outro = registrar(confirmado);
  assert.equal(outro.sucesso,true);
  assert.equal(registrar(confirmado).ids.length,2);
  for (const id of [original.idRecebimento, outro.idRecebimento]) {
    const estorno = livro[1].slice();
    estorno[1]='ESTORNO_RECEBIMENTO';
    estorno[11]='Estorno de '+id;
    estorno[6]=250;
    livro.push(estorno);
  }
  assert.equal(registrar(dados).ids.length,2);
  livro.push(livro.at(-2).slice(), livro.at(-1).slice());
  assert.equal(registrar(dados).sucesso,true);
});
