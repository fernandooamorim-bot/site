// O valor final do fechamento já inclui créditos e descontos. As baixas vinculadas
// detalham esse pagamento. Só as despesas avulsas entram como pagamentos adicionais.
function pagamentosVendedorDashboard_(ss, movimentos, vendedor, ano, anos) {
  const fechamentos = linhasBanda_(ss.getSheetByName('FECHAMENTOS_COMISSAO'));
  const f = dashboardV2Indice_(fechamentos[0]);
  const m = dashboardV2Indice_(movimentos[0]);
  const texto = valor => String(valor || '').trim();
  const centavos = valor => {
    const numero = normalizarNumeroEntrada_(valor, {allowNegative: true});
    return numero === null ? null : Math.round(numero * 100);
  };
  const meses = Array.from({length: 12}, (_, i) => ({
    mes: i + 1, comissoes: 0, adicionais: 0, total: 0, itens: []
  }));
  const porFechamento = new Map();
  const vistos = new Set();
  let semDataConfirmada = 0;
  let conferir = false;

  function registrar(data, descricao, valor, adicional) {
    if (!data || valor === null) {
      conferir = true;
      return;
    }
    anos.add(data.getFullYear());
    if (data.getFullYear() !== ano || valor === 0) return;
    const mes = meses[data.getMonth()];
    mes[adicional ? 'adicionais' : 'comissoes'] += valor;
    mes.total += valor;
    mes.itens.push({dia: data.getDate(), descricao, valor: valor / 100});
  }

  for (const linha of fechamentos.slice(1)) {
    if (texto(linha[f('ID_VENDEDOR')]) !== vendedor || texto(linha[f('STATUS')]) !== 'CONFIRMADO') continue;
    const id = texto(linha[f('ID_FECHAMENTO')]);
    const data = dashboardV2Data_(linha[f('DATA_GERACAO')]);
    const final = centavos(linha[f('VALOR_FINAL')]);
    const credito = centavos(linha[f('AJUSTE_CREDITO')]) || 0;
    if (!id || !data || final === null || credito < 0 || porFechamento.has(id)) {
      conferir = true;
      continue;
    }
    porFechamento.set(id, {data, final, credito, adicionais: []});
  }

  for (const linha of movimentos.slice(1)) {
    if (texto(linha[9]) !== vendedor || statusFinanceiroNormalizado_(linha[15]) !== 'PROCESSADO') continue;
    const tipo = texto(linha[1]);
    if (tipo !== 'COMISSAO_GERADA' && tipo !== 'DESPESA_BANDA') continue;
    const id = texto(linha[0]);
    const referencia = texto(linha[14]);
    const fechamento = porFechamento.get(referencia);
    if (tipo === 'COMISSAO_GERADA' && fechamento) continue;
    const valor = centavos(linha[6]);
    const data = dashboardV2Data_(linha[5]);
    if (!id || vistos.has(id) || valor === null || valor < 0) {
      conferir = true;
      continue;
    }
    vistos.add(id);
    if (tipo === 'COMISSAO_GERADA') {
      // A migração gravou a data do evento, que não comprova o dia do pagamento.
      if (!data) conferir = true;
      else {
        anos.add(data.getFullYear());
        if (data.getFullYear() === ano) semDataConfirmada += valor;
      }
      continue;
    }
    const descricao = texto(linha[m('OBSERVACOES')]).replace(/^[^•]+•\s*/, '').slice(0, 120) || 'Pagamento adicional';
    if (fechamento) fechamento.adicionais.push({descricao, valor});
    else if (!referencia) registrar(data, descricao, valor, true);
    else conferir = true;
  }

  for (const {data, final, credito, adicionais} of porFechamento.values()) {
    const detalhado = adicionais.reduce((soma, item) => soma + item.valor, 0);
    if (detalhado > credito) {
      conferir = true;
      registrar(data, 'Pagamento do fechamento', final, false);
      continue;
    }
    registrar(data, 'Comissão líquida do fechamento', final - credito, false);
    for (const item of adicionais) registrar(data, item.descricao, item.valor, true);
    registrar(data, 'Outros créditos do fechamento', credito - detalhado, true);
  }

  const somar = chave => meses.reduce((soma, mes) => soma + mes[chave], 0) / 100;
  const totais = {comissoes: somar('comissoes'), adicionais: somar('adicionais'), total: somar('total')};
  for (const mes of meses) {
    mes.itens.sort((a, b) => a.dia - b.dia);
    mes.comissoes /= 100;
    mes.adicionais /= 100;
    mes.total /= 100;
  }
  return {totais, meses, semDataConfirmada: semDataConfirmada / 100, conferir};
}
