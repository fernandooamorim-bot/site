// Os ganhos usam a comissão paga por evento e cada despesa baixada para o vendedor.
// O fechamento é uma conferência de caixa, pois já contém créditos e descontos.
function pagamentosVendedorDashboard_(ss, movimentos, vendedor, ano, anos, comissoesPorMes, hoje) {
  const m = dashboardV2Indice_(movimentos[0]);
  const texto = valor => String(valor || '').trim();
  const centavos = valor => {
    const numero = normalizarNumeroEntrada_(valor, {allowNegative: true});
    return numero === null ? null : Math.round(numero * 100);
  };
  const meses = comissoesPorMes.map(({mes, valor}) => ({
    mes, comissoes: valor, adicionais: 0, total: valor, itens: []
  }));
  const vistos = new Set();
  let conferir = false;
  let avulsos = 0;
  for (const linha of movimentos.slice(1)) {
    if (texto(linha[9]) !== vendedor || texto(linha[1]) !== 'DESPESA_BANDA' ||
        statusFinanceiroNormalizado_(linha[15]) !== 'PROCESSADO') continue;
    const id = texto(linha[0]);
    const data = dashboardV2Data_(linha[5]);
    const valor = centavos(linha[6]);
    if (!id || vistos.has(id) || !data || valor === null || valor <= 0) {
      conferir = true;
      continue;
    }
    vistos.add(id);
    anos.add(data.getFullYear());
    if (data.getFullYear() !== ano) continue;
    const mes = meses[data.getMonth()];
    const descricao = texto(linha[m('OBSERVACOES')]).replace(/^[^•]+•\s*/, '').slice(0, 120) || 'Pagamento adicional';
    // A baixa vinculada já está incluída no valor final do fechamento.
    const avulso = !texto(linha[14]);
    if (avulso) avulsos += valor;
    mes.itens.push({dia: data.getDate(), descricao, valor: valor / 100, avulso});
    mes.adicionais += valor;
  }

  for (const mes of meses) {
    mes.itens.sort((a, b) => a.dia - b.dia);
    mes.total = (Math.round(mes.comissoes * 100) + mes.adicionais) / 100;
    mes.adicionais /= 100;
  }
  const somar = chave => meses.reduce((soma, mes) => soma + Math.round(mes[chave] * 100), 0) / 100;
  const totais = {comissoes: somar('comissoes'), adicionais: somar('adicionais'), total: somar('total')};

  // O total inclui pagamentos de eventos futuros. O divisor só avança na virada do mês.
  const anoAtual = hoje.getFullYear();
  const mesesEncerrados = ano === anoAtual ? hoje.getMonth() : (ano < anoAtual ? 12 : 0);
  const mediaMensal = mesesEncerrados
    ? Math.round(Math.round(totais.total * 100) / mesesEncerrados) / 100
    : null;

  const fechamentos = linhasBanda_(ss.getSheetByName('FECHAMENTOS_COMISSAO'));
  const f = dashboardV2Indice_(fechamentos[0]);
  const ids = new Set();
  let liquido = 0;
  for (const linha of fechamentos.slice(1)) {
    if (texto(linha[f('ID_VENDEDOR')]) !== vendedor || texto(linha[f('STATUS')]) !== 'CONFIRMADO') continue;
    const id = texto(linha[f('ID_FECHAMENTO')]);
    const data = dashboardV2Data_(linha[f('DATA_GERACAO')]);
    const final = centavos(linha[f('VALOR_FINAL')]);
    if (!id || !data || final === null || ids.has(id)) {
      conferir = true;
      continue;
    }
    ids.add(id);
    anos.add(data.getFullYear());
    if (data.getFullYear() === ano) liquido += final;
  }
  return {totais, meses, mesesEncerrados, mediaMensal, liquidoFechamentos: liquido / 100,
    avulsos: avulsos / 100, totalLiquido: (liquido + avulsos) / 100, conferir};
}
