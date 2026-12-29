// Os ganhos usam a comissão paga por evento e cada despesa baixada para o vendedor.
// O fechamento é uma conferência de caixa, pois já contém créditos e descontos.
function pagamentosVendedorDashboard_(ss, movimentos, vendedor, ano, anos, comissoesPorMes, hoje, eventos) {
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
  const comissoesRegistradas = comissoesRegistradasVendedor_(eventos, movimentos, fechamentos, vendedor, ano);
  return {totais, meses, mesesEncerrados, mediaMensal, liquidoFechamentos: liquido / 100,
    avulsos: avulsos / 100, totalLiquido: (liquido + avulsos) / 100, conferir, comissoesRegistradas};
}

// Recorte independente da visão por evento. Só devolve totais do vendedor autenticado.
function comissoesRegistradasVendedor_(eventos, movimentos, fechamentos, vendedor, ano) {
  const anosEventos = new Map();
  for (const evento of eventos.slice(1)) {
    if (String(evento[COL.ID_VENDEDOR] || '').trim() !== vendedor) continue;
    const data = dashboardV2Data_(evento[COL.DATA_EVENTO]);
    if (data) anosEventos.set(String(evento[COL.ID_EVENTO]).trim(), data.getFullYear());
  }
  const datas = datasPagamentoComissoesBanda_(null, null, fechamentos);
  const porAno = new Map();
  const vistos = new Set();
  let semFechamento = 0;
  let total = 0;
  for (const linha of movimentos.slice(1)) {
    if (String(linha[9] || '').trim() !== vendedor || linha[1] !== 'COMISSAO_GERADA' ||
        statusFinanceiroNormalizado_(linha[15]) !== 'PROCESSADO') continue;
    const id = String(linha[0] || '').trim();
    const fechamento = datas.get(linha[14]);
    const data = fechamento || dashboardV2Data_(linha[5]);
    const valor = normalizarNumeroEntrada_(linha[6], {allowZero:false});
    if (!id || vistos.has(id) || !data || data.getFullYear() !== ano || valor === null) continue;
    vistos.add(id);
    const anoEvento = anosEventos.get(String(linha[3] || '').trim()) || 0;
    const centavos = Math.round(valor * 100);
    porAno.set(anoEvento, (porAno.get(anoEvento) || 0) + centavos);
    if (!fechamento) semFechamento += centavos;
    total += centavos;
  }
  const origens = Array.from(porAno, ([anoEvento, valor]) => ({ano:anoEvento, valor:valor / 100}))
    .sort((a,b) => a.ano - b.ano);
  return {total:total / 100, origens, semFechamento:semFechamento / 100};
}
