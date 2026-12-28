const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function ambienteDashboardComercial() {
  const eventos = [[]];
  const movimentos = [[]];
  const usuarios = [['EMAIL', 'PERFIL', 'STATUS', 'ID_VENDEDOR'],
    ['v@example.test', 'Administrador', 'Ativo', 2],
    ['b@example.test', 'Administrador', 'Ativo', '']];
  const abas = {EVENTOS: eventos, MOVIMENTACOES_FINANCEIRAS: movimentos, USUARIOS: usuarios};
  const ctx = vm.createContext({
    SpreadsheetApp: {getActiveSpreadsheet: () => ({getSheetByName: nome => ({
      getLastRow: () => abas[nome].length,
      getRange: () => ({getValues: () => abas[nome]}),
      getDataRange: () => ({getValues: () => abas[nome]})
    })})}
  });
  for (const file of ['api-auth', 'colunas-constantes', 'gestao-eventos-utils',
    'gestao-eventos-financeiro', 'dashboard-comercial']) {
    vm.runInContext(fs.readFileSync(file + '.js', 'utf8'), ctx);
  }
  const col = vm.runInContext('COL', ctx);
  function evento(id, data, vendedor, status = 'ATIVO') {
    const linha = [];
    linha[col.ID_EVENTO] = id;
    linha[col.TIPO_REGISTRO] = 'Evento';
    linha[col.DATA_EVENTO] = data;
    linha[col.VALOR_TOTAL] = 1000;
    linha[col.VALOR_RECEBIDO] = 300;
    linha[col.STATUS_GERAL] = status;
    linha[col.ID_VENDEDOR] = vendedor;
    linha[col.VALOR_COMISSAO_CALCULADO] = 100;
    linha[col.FOLHA_CUSTO_VALOR] = 9876;
    linha[col.NOME_CONTRATANTE] = 'Evento ' + id;
    eventos.push(linha);
  }
  function mov(id, tipo, valor, vendedor, status = 'PROCESSADO') {
    const linha = [];
    linha[1] = tipo;
    linha[3] = id;
    linha[6] = valor;
    linha[9] = vendedor;
    linha[15] = status;
    movimentos.push(linha);
  }
  evento('A', '15/01/2026', 2);
  evento('B', '2026-02-01', 8);
  evento('C', '20/03/2026', 2, 'CANCELADO');
  evento('D', '18/04/2026', 2, 'CANCELADO');
  evento('E', '12/05/2025', 2);
  evento('F', '12/05/2027', 2);
  evento('G', '04/06/2026', 8);
  mov('A', 'RECEBIMENTO_CLIENTE', 1200);
  mov('A', 'COMISSAO_GERADA', 33.33, 2);
  mov('A', 'COMISSAO_GERADA', 66.67, 2);
  mov('A', 'COMISSAO_GERADA', 40, 2, 'CANCELADO');
  mov('A', 'COMISSAO_GERADA', 800, 8);
  mov('B', 'RECEBIMENTO_CLIENTE', 500);
  mov('B', 'ESTORNO_RECEBIMENTO', 100);
  mov('B', 'COMISSAO_GERADA', 90, 8, 'PENDENTE');
  mov('C', 'RECEBIMENTO_CLIENTE', 250);
  mov('C', 'COMISSAO_GERADA', 25, 2, 'PENDENTE');
  mov('D', 'RECEBIMENTO_CLIENTE', 200);
  mov('D', 'ESTORNO_RECEBIMENTO', 200);
  return email => {
    ctx.getUsuarioAtual = () => ctx.buscarUsuarioPorEmail(email);
    return ctx.obterDashboardGestao({ano: 2026, idVendedor: 8, perfil: 'Proprietário'});
  };
}

test('saldos individuais, estornos, retenções e comparação anual seguem o mês do evento', () => {
  const d = ambienteDashboardComercial()('v@example.test');
  assert.equal(d.resumo.financeiro.contrato, 3000);
  assert.equal(d.resumo.financeiro.recebido, 2150);
  assert.equal(d.resumo.financeiro.recebidoCancelados, 250);
  assert.equal(d.resumo.financeiro.pendente, 1300);
  assert.equal(d.visaoMensal.contratado[1].pendente, 600);
  assert.equal(d.visaoMensal.recebidoHibrido[3].valor, 0);
  assert.equal(d.comparativo.map(x => x.contrato).join(), '1000,3000,1000');
  assert.equal(d.visaoMensal.totais.comissaoPendenteEvento, 25);
  assert.equal(d.visaoMensal.totais.comissaoGeradaEvento, 125);
  assert.equal(d.comissoes[0].comissao.status, 'QUITADO');
  assert.equal(d.comissoes.some(x => x.idEvento === 'B'), false);
  assert.doesNotMatch(JSON.stringify(d), /9876|folha|liquido|margem|saidas|rankingVendedores/i);
});

test('conta sem vínculo mantém vendas e não herda comissões da sessão anterior', () => {
  const consultar = ambienteDashboardComercial();
  consultar('v@example.test');
  const d = consultar('b@example.test');
  assert.equal(d.vendedorVinculado, false);
  assert.equal(d.comissoes.length, 0);
  assert.equal(d.visaoMensal.totais.comissaoPagaEvento, undefined);
  assert.equal(d.resumo.financeiro.recebido, 2150);
});
