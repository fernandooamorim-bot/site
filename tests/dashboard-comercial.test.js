const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function ambienteDashboardComercial(hoje = new Date(2026, 2, 1), dataEventoA = '15/01/2026') {
  const eventos = [[]];
  const movimentos = [[]];
  movimentos[0][11] = 'OBSERVACOES';
  const usuarios = [['EMAIL', 'PERFIL', 'STATUS', 'ID_VENDEDOR'],
    ['v@example.test', 'Administrador', 'Ativo', 2],
    ['b@example.test', 'Administrador', 'Ativo', '']];
  const fechamentos = [['ID_FECHAMENTO', 'ID_VENDEDOR', 'STATUS', 'DATA_GERACAO', 'VALOR_FINAL', 'AJUSTE_CREDITO']];
  const abas = {EVENTOS: eventos, MOVIMENTACOES_FINANCEIRAS: movimentos, USUARIOS: usuarios,
    FECHAMENTOS_COMISSAO: fechamentos};
  const ctx = vm.createContext({
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [hoje.getTime()]));
      }
    },
    SpreadsheetApp: {getActiveSpreadsheet: () => ({getSheetByName: nome => ({
      getLastRow: () => abas[nome].length,
      getLastColumn: () => abas[nome][0].length,
      getRange: () => ({getValues: () => abas[nome]}),
      getDataRange: () => ({getValues: () => abas[nome]})
    })})}
  });
  for (const file of ['api-auth', 'colunas-constantes', 'gestao-eventos-utils',
    'gestao-eventos-financeiro', 'dashboard-gestao-v2', 'despesas-banda',
    'dashboard-pagamentos-vendedor', 'dashboard-comercial']) {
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
    linha[col.VALOR_COMISSAO_CALCULADO] = id === 'A' ? 350 : 100;
    linha[col.FOLHA_CUSTO_VALOR] = 9876;
    linha[col.NOME_CONTRATANTE] = 'Evento ' + id;
    eventos.push(linha);
  }
  function mov(id, tipo, valor, vendedor, status = 'PROCESSADO') {
    const linha = [];
    linha[0] = 'movimento-' + movimentos.length;
    linha[1] = tipo;
    linha[3] = id;
    linha[5] = '15/01/2025';
    linha[14] = 'F2';
    linha[6] = valor;
    linha[9] = vendedor;
    linha[15] = status;
    movimentos.push(linha);
  }
  evento('A', dataEventoA, 2);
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
  function pagamento(id, tipo, valor, data, referencia, vendedor = 2, status = 'PROCESSADO') {
    const linha = [];
    linha[0] = id;
    linha[1] = tipo;
    linha[3] = 'E';
    linha[5] = data;
    linha[6] = valor;
    linha[9] = vendedor;
    linha[11] = 'Comercial • Ajuda de custo';
    linha[14] = referencia;
    linha[15] = status;
    movimentos.push(linha);
  }
  fechamentos.push(['F1', 2, 'CONFIRMADO', '02/01/2026', 1470.01, 500],
    ['F2', 2, 'CONFIRMADO', '31/12/2025', 100, 0],
    ['F3', 8, 'CONFIRMADO', '15/05/2026', 640, 0],
    ['F4', 2, 'CANCELADO', '20/12/2026', 1000, 0]);
  pagamento('M1', 'COMISSAO_GERADA', 1000.01, '31/12/2025', 'F1');
  pagamento('M2', 'DESPESA_BANDA', 500, '02/01/2026', 'F1');
  pagamento('M3', 'DESPESA_BANDA', 10000, '20/12/2026', '');
  movimentos.at(-1)[11] = 'Comercial • Bônus anual';
  pagamento('M4', 'DESPESA_BANDA', 500, '20/02/2026', '');
  pagamento('M5', 'DESPESA_BANDA', 500, '01/03/2026', '', 2, 'PENDENTE');
  pagamento('M6', 'DESPESA_BANDA', 500, '01/04/2026', '', 2, 'CANCELADO');
  pagamento('M7', 'COMISSAO_GERADA', 250, '01/01/2026', 'LEGADO_SALDO_INICIAL');
  movimentos.at(-1)[3] = 'A';
  pagamento('M8', 'DESPESA_BANDA', 200, '12/12/2026', '', 8);
  pagamento('M9', 'AJUSTE_COMISSAO_ESTORNO', -30, '02/01/2026', 'F1');
  return (email, ano = 2026) => {
    ctx.getUsuarioAtual = () => ctx.buscarUsuarioPorEmail(email);
    return ctx.obterDashboardGestao({ano, idVendedor: 8, perfil: 'Proprietário'});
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
  assert.equal(d.visaoMensal.totais.comissaoGeradaEvento, 375);
  assert.equal(d.comissoes[0].comissao.valores.pago, 350);
  assert.equal(d.comissoes[0].comissao.status, 'QUITADO');
  assert.equal(d.comissoes.some(x => x.idEvento === 'B'), false);
  assert.doesNotMatch(JSON.stringify(d), /9876|folha|"liquido"|margem|saidas|rankingVendedores/i);
});

test('conta sem vínculo mantém vendas e não herda comissões da sessão anterior', () => {
  const consultar = ambienteDashboardComercial();
  consultar('v@example.test');
  const d = consultar('b@example.test');
  assert.equal(d.vendedorVinculado, false);
  assert.equal(d.comissoes.length, 0);
  assert.equal(d.visaoMensal.totais.comissaoPagaEvento, undefined);
  assert.equal(d.pagamentos, undefined);
  assert.equal(d.resumo.financeiro.recebido, 2150);
});

test('ganhos por ano do evento e adicionais por baixa, sem deduzir parcelas de empréstimos', () => {
  const p = ambienteDashboardComercial()('v@example.test').pagamentos;
  assert.equal(p.totais.total, 11350);
  assert.equal(p.mesesEncerrados, 2);
  assert.equal(p.mediaMensal, 5675);
  assert.equal(p.totais.comissoes, 350);
  assert.equal(p.comissoesRegistradas.total, 1250.01);
  assert.equal(p.comissoesRegistradas.semFechamento, 250);
  assert.equal(p.comissoesRegistradas.origens.find(o=>o.ano===2025).valor,1000.01);
  assert.equal(p.comissoesRegistradas.origens.find(o=>o.ano===2026).valor,250);
  assert.equal(p.meses[0].comissoes, 350);
  assert.equal(p.meses[1].comissoes, 0);
  assert.equal(p.totais.adicionais, 11000);
  assert.equal(p.meses[0].itens.length, 1);
  assert.equal(p.meses[0].itens[0].descricao, 'Ajuda de custo');
  assert.equal(p.meses[0].total, 850);
  assert.equal(p.meses[1].total, 500);
  assert.equal(p.meses[11].total, 10000);
  assert.equal(p.meses[11].itens[0].descricao, 'Bônus anual');
  assert.equal(p.liquidoFechamentos, 1470.01);
  assert.equal(p.avulsos, 10500);
  assert.equal(p.totalLiquido, 11970.01);
  assert.equal(p.meses[0].itens[0].avulso, false);
  assert.equal(p.meses[1].itens[0].avulso, true);
  assert.equal(p.meses[11].itens[0].avulso, true);
  assert.equal(p.conferir, false);
  const anoAnterior = ambienteDashboardComercial()('v@example.test', 2025).pagamentos;
  assert.equal(anoAnterior.totais.total, 1000.01);
  assert.equal(anoAnterior.mesesEncerrados, 12);
  assert.equal(anoAnterior.mediaMensal, 83.33);
  const semGanhos = ambienteDashboardComercial()('v@example.test', 2027).pagamentos;
  assert.equal(semGanhos.mesesEncerrados, 0);
  assert.equal(semGanhos.mediaMensal, null);
  assert.equal(semGanhos.totalLiquido, 0);
  assert.equal(anoAnterior.meses[4].total, 1000.01);
  assert.equal(anoAnterior.liquidoFechamentos, 100);
  assert.equal(anoAnterior.avulsos, 0);
  assert.equal(anoAnterior.totalLiquido, 100);
  assert.equal(p.meses.reduce((s, m) => s + Math.round(m.total * 100), 0), 1135000);
});

test('a média inclui meses zerados e todo o valor pago, inclusive de eventos futuros', () => {
  const consultar = ambienteDashboardComercial(new Date(2026, 3, 1), '15/08/2026');
  const p = consultar('v@example.test').pagamentos;
  assert.equal(p.meses[2].total, 0);
  assert.equal(p.meses[7].comissoes, 350);
  assert.equal(p.mesesEncerrados, 3);
  assert.equal(p.mediaMensal, 3783.33);
  const semGanhos = consultar('v@example.test', 2024).pagamentos;
  assert.equal(semGanhos.mesesEncerrados, 12);
  assert.equal(semGanhos.mediaMensal, 0);
});

test('a virada do ano encerra o décimo segundo mês e reinicia o divisor em janeiro', () => {
  const consultar = ambienteDashboardComercial(new Date(2026, 0, 1));
  const janeiro = consultar('v@example.test').pagamentos;
  assert.equal(janeiro.totais.total, 11350);
  assert.equal(janeiro.mesesEncerrados, 0);
  assert.equal(janeiro.mediaMensal, null);
  const anterior = consultar('v@example.test', 2025).pagamentos;
  assert.equal(anterior.mesesEncerrados, 12);
  assert.equal(anterior.mediaMensal, 83.33);
});
