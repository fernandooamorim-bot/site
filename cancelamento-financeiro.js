/** Cancelamento operacional não apaga o livro financeiro. Funções puras. */
function planejarCancelamentoFinanceiro_(dados, idEvento) {
  const head = (dados && dados[0]) || [];
  const col = nome => head.indexOf(nome);
  const obrigatorias = ['ID_EVENTO', 'ID_MOVIMENTACAO', 'TIPO_MOVIMENTACAO', 'STATUS', 'VALOR'];
  if (obrigatorias.some(nome => col(nome) < 0)) throw new Error('Cabeçalhos financeiros incompletos.');
  const plano = { recebido: 0, estornado: 0, comissao: 0, bv: 0, nf: 0, folha: 0, pendentes: 0, processados: 0 };
  const snapshot = [];
  const tipos = { RECEBIMENTO_CLIENTE: 'recebido', ESTORNO_RECEBIMENTO: 'estornado', COMISSAO_GERADA: 'comissao', BV_EVENTO: 'bv', NF_EVENTO: 'nf', FOLHA_EVENTO: 'folha' };
  for (let i = 1; i < dados.length; i++) {
    const row = dados[i];
    if (String(row[col('ID_EVENTO')] || '').trim() !== String(idEvento).trim()) continue;
    const status = String(row[col('STATUS')] || '').trim().toUpperCase();
    if (status === 'CANCELADO') continue;
    const tipo = String(row[col('TIPO_MOVIMENTACAO')] || '').trim();
    const valor = Number(row[col('VALOR')]);
    if (!tipos[tipo] || !Number.isFinite(valor) || valor < 0 || !['PROCESSADO', 'PENDENTE'].includes(status)) {
      throw new Error('Há movimento não reconhecido. Regularize a movimentação antes de cancelar.');
    }
    snapshot.push([String(row[col('ID_MOVIMENTACAO')]), tipo, status, valor]);
    if (status === 'PENDENTE') plano.pendentes++;
    else { plano.processados++; plano[tipos[tipo]] += valor; }
  }
  for (const key of ['recebido', 'estornado', 'comissao', 'bv', 'nf', 'folha']) plano[key] = Number(plano[key].toFixed(2));
  plano.retido = Number((plano.recebido - plano.estornado).toFixed(2));
  if (plano.retido < 0) throw new Error('Estornos excedem os recebimentos. Regularize antes de cancelar.');
  plano.resultado = Number((plano.retido - plano.comissao - plano.bv - plano.nf - plano.folha).toFixed(2));
  plano.confirmacao = JSON.stringify(snapshot);
  return plano;
}

function validarSaldoEstorno_(dados, idRecebimento, valorEstorno) {
  const head = dados[0] || [];
  const c = nome => head.indexOf(nome);
  const receb = dados.slice(1).find(row => String(row[c('ID_MOVIMENTACAO')]) === String(idRecebimento));
  if (!receb || receb[c('TIPO_MOVIMENTACAO')] !== 'RECEBIMENTO_CLIENTE' || receb[c('STATUS')] !== 'PROCESSADO') {
    throw new Error('Somente recebimentos processados podem ser estornados.');
  }
  const valor = Number(valorEstorno);
  const total = dados.slice(1).reduce((soma, row) => {
    if (row[c('TIPO_MOVIMENTACAO')] !== 'ESTORNO_RECEBIMENTO' || row[c('STATUS')] !== 'PROCESSADO') return soma;
    return extrairIdRecebimentoDaObservacao(String(row[c('OBSERVACOES')] || '')) === String(idRecebimento)
      ? soma + Number(row[c('VALOR')]) : soma;
  }, 0);
  const disponivel = Math.round((Number(receb[c('VALOR')]) - total) * 100);
  if (!Number.isFinite(valor) || valor <= 0 || Math.abs(valor * 100 - Math.round(valor * 100)) > 0.00001 || Math.round(valor * 100) > disponivel) {
    throw new Error('Valor inválido ou superior ao saldo disponível para reembolso.');
  }
  return valor;
}
