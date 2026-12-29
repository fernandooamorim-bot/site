/** A visão comercial usa a identidade autenticada e nunca aceita o vendedor do navegador. */
function painelComercialAdministrador_(usuario) {
  return !!usuario && normalizarPerfilAcl_(usuario.PERFIL) === 'administrador';
}

function vendedorPainelComercial_(usuario, movimentos) {
  const id = String(usuario.ID_VENDEDOR || '').trim();
  if (!id) return null;
  const proprios = movimentos.filter((linha, i) => i === 0 || String(linha[9] || '').trim() === id);
  return { id, mapa: agruparComissoesFinanceirasPorEvento_(proprios) };
}

function comissaoPainelComercial_(linha, vendedor) {
  if (!vendedor || String(linha[COL.ID_VENDEDOR] || '').trim() !== vendedor.id) return null;
  const id = String(linha[COL.ID_EVENTO] || '').trim();
  return lerComissaoEvento_(id, [linha], [], vendedor.mapa);
}

function obterPainelComercial_(usuario, ano) {
  if (!painelComercialAdministrador_(usuario)) throw new Error('FORBIDDEN_ACTION: dashboard:comercial');
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) throw new Error('Ano inválido.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ler = (nome, largura) => {
    const aba = ss.getSheetByName(nome);
    if (!aba) throw new Error('Aba financeira indisponível.');
    return aba.getRange(1, 1, Math.max(1, aba.getLastRow()), largura).getValues();
  };
  const eventos = ler('EVENTOS', COL.NOME_EVENTO + 1);
  const movimentos = ler('MOVIMENTACOES_FINANCEIRAS', 16);
  const livro = agruparMovimentacoesFinanceirasPorEvento_(movimentos);
  const vendedor = vendedorPainelComercial_(usuario, movimentos);
  const anos = new Set();
  const comparativo = [ano - 1, ano, ano + 1].map(a => ({ano: a, eventos: 0, contrato: 0}));
  const meses = Array.from({length: 12}, (_, i) => ({mes: i + 1, eventos: 0, valor: 0,
    recebido: 0, recebidoCancelados: 0, pendente: 0, gerado: 0, pago: 0, aPagar: 0}));
  const comissoes = [], parceiros = [], proximos = [];
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const limite = new Date(hoje);
  limite.setDate(limite.getDate() + 30);
  const moeda = valor => Math.round(valor * 100) / 100;
  for (const linha of eventos.slice(1)) {
    const id = String(linha[COL.ID_EVENTO] || '').trim();
    if (!id || String(linha[COL.TIPO_REGISTRO] || '').trim() !== 'Evento') continue;
    const data = normalizarData(linha[COL.DATA_EVENTO]);
    if (!data || isNaN(data.getTime())) continue;
    const anoEvento = data.getFullYear();
    anos.add(anoEvento);
    const cancelado = String(linha[COL.STATUS_GERAL] || '').trim() === 'CANCELADO';
    const valorContrato = Number(linha[COL.VALOR_TOTAL]) || 0;
    const anual = comparativo.find(a => a.ano === anoEvento);
    if (anual && !cancelado) {
      anual.eventos++;
      anual.contrato = moeda(anual.contrato + valorContrato);
    }
    if (anoEvento !== ano) continue;
    const mov = livro[id];
    if (cancelado && !mov) continue;
    const mes = meses[data.getMonth()];
    const totalRecebido = moeda(mov && mov.temRecebimentoProcessado ? mov.recebido :
      (cancelado ? 0 : Number(linha[COL.VALOR_RECEBIDO]) || 0));
    const valorPendente = cancelado ? 0 : moeda(Math.max(0, valorContrato - totalRecebido));
    mes.recebido += totalRecebido;
    if (cancelado) mes.recebidoCancelados += totalRecebido;
    else {
      mes.eventos++;
      mes.valor += valorContrato;
      mes.pendente += valorPendente;
      parceiros.push({idEvento: id, nomeCerimonialista: linha[COL.NOME_CERIMONIALISTA], recebido: totalRecebido});
    }
    const nomeEvento = obterNomeEventoExibicao_(linha);
    const dataEvento = [data.getDate(), data.getMonth() + 1, anoEvento].map(n => String(n).padStart(2, '0')).join('/');
    if (!cancelado && data >= hoje && data <= limite) {
      proximos.push({idEvento: id, nomeEvento, dataEvento, valorPendente});
    }
    const comissao = comissaoPainelComercial_(linha, vendedor);
    if (!comissao || (!comissao.existe && !comissao.valores.gerado)) continue;
    const valores = comissao.valores;
    mes.gerado += valores.gerado;
    mes.pago += valores.pago;
    mes.aPagar += valores.pendente;
    comissoes.push({idEvento: id, tipoRegistro: 'Evento', nomeEvento, dataEvento, valorContrato,
      totalRecebido, valorPendente, statusEvento: cancelado ? 'CANCELADO' : 'ATIVO', comissao});
  }
  const soma = campo => moeda(meses.reduce((total, mes) => total + mes[campo], 0));
  const financeiro = {contrato: soma('valor'), recebido: soma('recebido'),
    recebidoCancelados: soma('recebidoCancelados'), pendente: soma('pendente')};
  const visaoMensal = {
    contratado: meses.map(m => ({mes: m.mes, valor: moeda(m.valor), eventos: m.eventos, pendente: moeda(m.pendente)})),
    recebidoHibrido: meses.map(m => ({mes: m.mes, valor: moeda(m.recebido), recebidoCancelados: moeda(m.recebidoCancelados)})),
    totais: {contratado: financeiro.contrato, recebidoHibrido: financeiro.recebido}
  };
  let pagamentos;
  if (vendedor) {
    visaoMensal.comissaoGeradaEvento = meses.map(m => ({mes: m.mes, valor: moeda(m.gerado)}));
    visaoMensal.comissaoPagaEvento = meses.map(m => ({mes: m.mes, valor: moeda(m.pago)}));
    visaoMensal.totais.comissaoGeradaEvento = soma('gerado');
    visaoMensal.totais.comissaoPagaEvento = soma('pago');
    visaoMensal.totais.comissaoPendenteEvento = soma('aPagar');
    pagamentos = pagamentosVendedorDashboard_(ss, movimentos, vendedor.id, ano, anos, visaoMensal.comissaoPagaEvento, hoje, eventos);
  }
  return {sucesso: true, ano, anosDisponiveis: Array.from(anos).sort((a, b) => a - b),
    resumo: {financeiro, eventos: {total: soma('eventos')}}, visaoMensal, comparativo,
    parceiros, comissoes, vendedorVinculado: !!vendedor, proximos30dias: proximos,
    ...(pagamentos ? {pagamentos} : {})};
}
