// Livro de movimentos. Um fechamento referencia várias comissões, mas não é outra saída.
function consultarHistoricoFinanceiro_(params) {
  exigirPerfilProprietario_();
  const base = String(params.base || 'movimento');
  const ano = String(params.ano || dataBanda_(new Date()).slice(0, 4));
  if (!['movimento', 'evento'].includes(base) || !/^(19|20)\d{2}$/.test(ano)) {
    throw new Error('Confira o ano e a data de referência.');
  }
  const ss = SpreadsheetApp.getActive();
  const eventos = linhasBanda_(ss.getSheetByName('EVENTOS'));
  const livro = linhasBanda_(ss.getSheetByName('MOVIMENTACOES_FINANCEIRAS'));
  const comprovantes = new Map();
  const datas = datasPagamentoComissoesBanda_(ss, comprovantes);
  return montarHistoricoFinanceiro_(eventos, livro, datas, comprovantes, ano, base);
}

function montarHistoricoFinanceiro_(eventos, livro, datas, comprovantes, ano, base, periodo) {
  const m = dashboardV2Indice_(livro[0]);
  const e = dashboardV2Indice_(eventos[0]);
  if (['TIPO_MOVIMENTACAO', 'ID_MOVIMENTACAO', 'ID_EVENTO', 'DATA_MOVIMENTACAO', 'VALOR', 'STATUS']
      .some(c => m(c) < 0) || e('ID_EVENTO') < 0 || e('DATA_EVENTO') < 0) {
    throw new Error('Confira a estrutura do livro financeiro.');
  }
  const porEvento = new Map();
  const anos = new Set([ano]);
  const itens = [];
  const comparacao = [];
  const noPeriodo = data => data && data >= periodo.inicio && data <= periodo.fim;
  const tipos = {
    RECEBIMENTO_CLIENTE: 'entrada', ESTORNO_RECEBIMENTO: 'estorno',
    COMISSAO_GERADA: 'comissao', BV_EVENTO: 'bv', NF_EVENTO: 'nf',
    FOLHA_EVENTO: 'folha', DESPESA_BANDA: 'banda', AJUSTE_COMISSAO_ESTORNO: 'ajuste'
  };
  const iso = valor => {
    const data = dashboardV2Data_(valor);
    return data ? dataBanda_(data) : '';
  };
  for (const evento of eventos.slice(1)) {
    const id = String(evento[e('ID_EVENTO')] || '').trim();
    if (id) porEvento.set(id, {
      data: iso(evento[e('DATA_EVENTO')]),
      nome: obterNomeEventoExibicao_(evento),
      status: String(evento[e('STATUS_GERAL')] || '')
    });
  }
  let semData = 0;
  let semValor = 0;
  for (const linha of livro.slice(1)) {
    if (dashboardV2TextoNormalizado_(linha[m('STATUS')]) !== 'PROCESSADO') continue;
    const tipo = dashboardV2TextoNormalizado_(linha[m('TIPO_MOVIMENTACAO')]);
    const categoria = tipos[tipo] || (dashboardV2TextoNormalizado_(linha[m('NATUREZA')]) === 'SAIDA' ? 'outras' : '');
    if (!categoria) continue;
    const idEvento = String(linha[m('ID_EVENTO')] || '').trim();
    const evento = porEvento.get(idEvento);
    const fechamento = String(linha[m('INCLUIDO_EM_FECHAMENTO')] || '').trim();
    const dataFechamento = categoria === 'comissao' && datas.get(fechamento);
    const data = iso(dataFechamento || linha[m('DATA_MOVIMENTACAO')]);
    const dataEvento = evento?.data || '';
    const referencia = base === 'evento' ? dataEvento : data;
    if (referencia) anos.add(referencia.slice(0, 4));
    else if (base === 'movimento' || idEvento) semData++;
    const principal = periodo ? noPeriodo(referencia) : referencia.startsWith(ano);
    // Na consulta individual, a segunda referência usa o mesmo livro e os mesmos filtros.
    const secundario = periodo && noPeriodo(base === 'evento' ? data : dataEvento);
    if (!principal && !secundario) continue;
    const nome = String(linha[m('CONTRAPARTE')] || '').trim();
    const idPessoa = String(linha[m('ID_CONTRAPARTE')] || '').trim();
    // O cerimonialista do cadastro não comprova quem recebeu a baixa histórica.
    const semDestino = categoria === 'bv' && /^(BV|N\/?A|SEM|NAO INFORMADO|[-–—])?$/.test(dashboardV2TextoNormalizado_(nome));
    const pessoa = semDestino ? '' : nome;
    const link = String((categoria === 'comissao' && comprovantes.get(fechamento)) || linha[m('LINK_COMPROVANTE')] || '').trim();
    const bruto = linha[m('VALOR')];
    const valor = normalizarNumeroEntrada_(typeof bruto === 'string' ? bruto.replace(/^R\$\s*/i, '') : bruto,
      {allowZero:true, allowNegative:true});
    if (valor === null) { semValor++; continue; }
    const detalhe = categoria === 'banda' ? String(linha[m('OBSERVACOES')] || '').slice(0, 220) : '';
    const item = {
      id: String(linha[m('ID_MOVIMENTACAO')] || ''), idEvento, dataEvento, data,
      evento: evento?.nome || String(linha[m('NOME_EVENTO')] || ''), statusEvento: evento?.status || '',
      categoria, valor: dashboardV2Dinheiro_(valor), pessoa, detalhe,
      chave: categoria === 'bv' && pessoa ? dashboardV2ChavePessoa_(idPessoa, pessoa) : '',
      fechamento: categoria === 'comissao' ? fechamento : '',
      dataOriginal: categoria === 'comissao' && !dataFechamento,
      comprovante: /^https:\/\/[^\s<>"']+$/.test(link) ? link : ''
    };
    if (periodo) {
      item.idPessoa = idPessoa;
      item.fechamento = fechamento;
      if (categoria === 'banda') {
        item.detalhe = detalhe.replace(/^[^•]+•\s*/, '');
        item.origem = String(linha[m('ID_DESPESA_ORIGEM')] || '').trim();
      }
    }
    if (principal) itens.push(item);
    if (secundario) comparacao.push(item);
  }
  itens.sort((a,b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id, 'pt-BR', {numeric:true}));
  return {sucesso:true, ano, base, anos:[...anos].sort().reverse(), itens, semData, semValor, ...(periodo ? {comparacao} : {})};
}
