(() => {
  const el = id => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const money = value => Number(value || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const monthName = month => new Date(2000, month - 1, 1).toLocaleString('pt-BR', {month: 'long'});
  const valueFor = (rows, month, key = 'valor') => Number(rows?.find(r => r.mes === month)?.[key] || 0);

  function renderResumo(data, month) {
    const {financeiro, eventos} = data.resumo;
    const {contratado, recebidoHibrido, totais, comissaoGeradaEvento, comissaoPagaEvento} = data.visaoMensal;
    const sold = month ? valueFor(contratado, month) : financeiro.contrato;
    const received = month ? valueFor(recebidoHibrido, month) : financeiro.recebido;
    const retained = month ? valueFor(recebidoHibrido, month, 'recebidoCancelados') : financeiro.recebidoCancelados;
    const balance = month ? valueFor(contratado, month, 'pendente') : financeiro.pendente;
    const count = month ? valueFor(contratado, month, 'eventos') : eventos.total;
    const rate = sold > 0 ? (received - retained) / sold * 100 : 0;
    text('kLblContrato', 'Vendido');
    text('kContrato', money(sold));
    text('kEventos', count + ' eventos');
    text('kRecebido', money(received));
    text('kPerc', rate.toFixed(1).replace('.', ',') + '% dos contratos ativos' +
      (retained ? ' · ' + money(retained) + ' retidos' : ''));
    text('kLblPendente', 'A receber');
    text('kPendente', money(balance));
    text('kPendEvt', 'Saldo dos clientes');
    el('kLblPendente').parentElement.querySelector('[data-tip]').dataset.tip =
      'Soma dos saldos em aberto de cada evento. Excedentes de outros clientes não reduzem esse valor.';
    const linked = data.vendedorVinculado === true;
    for (const id of ['kpiSaidasCard', 'kpiResultadoCard', 'kpiAlertasCard', 'cardAuditoriaComercial']) {
      el(id).classList.toggle('hidden', !linked);
    }
    el('kpisBlock').classList.toggle('sem-vendedor', !linked);
    if (!linked) return;
    const generated = month ? valueFor(comissaoGeradaEvento, month) : totais.comissaoGeradaEvento;
    const paid = month ? valueFor(comissaoPagaEvento, month) : totais.comissaoPagaEvento;
    const pending = month ? Math.max(0, generated - paid) : totais.comissaoPendenteEvento;
    const cards = [
      ['BV', 'Comissão gerada', generated, 'kBVPend', 'Total lançado', 'Comissões geradas para seus eventos.'],
      ['NF', 'Comissão paga', paid, 'kNFPend', 'Por mês do evento', 'Comissões pagas dos eventos do período, antes dos ajustes do fechamento.'],
      ['Riscos', 'Comissão a pagar', pending, 'kSubRiscos', 'Aguardando fechamento', 'Comissão gerada que ainda não foi paga.']
    ];
    for (const [id, title, amount, subtitle, detail, tip] of cards) {
      text('kLbl' + id, title);
      text('k' + id, money(amount));
      text(subtitle, detail);
      el('kTip' + id).dataset.tip = tip;
    }
  }

  function renderGraficos(data, month) {
    const {contratado, recebidoHibrido} = data.visaoMensal;
    const rows = contratado.map(m => ({mes: m.mes, vendido: m.valor,
      recebido: valueFor(recebidoHibrido, m.mes), pendente: m.pendente}));
    const maior = rows.reduce((a, m) => m.pendente > a.pendente ? m : a, {pendente: 0});
    text('maiorSaldoComercial', maior.pendente > 0
      ? 'Maior saldo a cobrar em ' + monthName(maior.mes) + ' · ' + money(maior.pendente)
      : 'Nenhum saldo a cobrar neste ano');
    const max = Math.max(1, ...rows.flatMap(m => [m.vendido, m.recebido, m.pendente]));
    const series = [['Contratado', 'vendido'], ['Recebido', 'recebido'], ['A receber', 'pendente']];
    el('graficosComerciais').innerHTML = series.map(([label, key]) => {
      const total = rows.reduce((s, r) => s + r[key], 0);
      const bars = rows.map(r => {
        const width = Math.max(0, r[key] / max * 100);
        return `<div class="bar ${month === r.mes ? 'mes-selecionado' : ''}"><div class="m">${String(r.mes).padStart(2, '0')}</div><div class="track"><div class="fill" style="width:${width}%"></div></div><div class="v">${money(r[key])}</div></div>`;
      }).join('');
      return `<div class="mini"><h3>${label}</h3><div class="bars">${bars}</div><div class="mini-total">Total do ano · ${money(total)}</div></div>`;
    }).join('');
  }

  function itemPagamento(item, mes) {
    const data = String(item.dia).padStart(2, '0') + '/' + String(mes).padStart(2, '0');
    return `<div class="pagamento-item">
      <time>${data}</time><span></span><strong>${money(item.valor)}</strong>
    </div>`;
  }

  function preencherDescricoes(box, itens) {
    // As descrições da planilha entram como texto, inclusive quando contêm HTML.
    const labels = box.querySelectorAll('.pagamento-item time + span');
    itens.forEach((item, i) => { labels[i].textContent = item.descricao; });
  }

  function renderLiquido(ano, pagamentos) {
    const {liquidoFechamentos, avulsos, totalLiquido, meses} = pagamentos;
    // A tela pode receber a resposta anterior durante a atualização do servidor.
    if (totalLiquido == null) {
      text('liquidoFechamentos', 'Líquido dos fechamentos de ' + ano + ' · ' + money(liquidoFechamentos));
      text('composicaoLiquida', '');
      return;
    }
    text('liquidoFechamentos', 'Pagamentos líquidos registrados em ' + ano + ' · ' + money(totalLiquido));
    const itens = meses.flatMap(m => m.itens.filter(item => item.avulso).map(item => ({...item, mes: m.mes})));
    const box = el('composicaoLiquida');
    box.innerHTML = `
      <div class="liquido-linha"><span>Líquido dos fechamentos confirmados no período</span><strong>${money(liquidoFechamentos)}</strong></div>
      <div class="liquido-linha"><span>Pagamentos avulsos</span><strong>${money(avulsos)}</strong></div>
      ${itens.map(item => itemPagamento(item, item.mes)).join('')}
      <div class="liquido-linha liquido-total"><span>Total líquido registrado</span><strong>${money(totalLiquido)}</strong></div>`;
    preencherDescricoes(box, itens);
  }

  function detalharComissoesRegistradas(ano, registros) {
    const box = el('comissoesRegistradas');
    box.hidden = !registros?.total;
    if (box.hidden) {
      box.innerHTML = '';
      return;
    }
    const linhas = registros.origens.map(item => {
      const origem = item.ano ? 'Eventos de ' + item.ano : 'Evento sem data identificada';
      return `<div class="liquido-linha"><span>${origem}</span><strong>${money(item.valor)}</strong></div>`;
    }).join('');
    box.innerHTML = `<summary>Comissões registradas em ${ano} · ${money(registros.total)}</summary>
      <p class="sub">Por data do fechamento. Quando falta essa data, vale a data do lançamento.</p>
      ${linhas}
      ${registros.semFechamento ? `<p class="sub">Deste total, ${money(registros.semFechamento)} constam pela data do lançamento, sem confirmação da data do pagamento.</p>` : ''}`;
  }

  function renderPagamentos(data, month) {
    const pagamentos = data.vendedorVinculado && data.pagamentos;
    el('cardPagamentosVendedor').classList.toggle('hidden', !pagamentos);
    if (!pagamentos) {
      for (const id of ['resumoPagamentos', 'avisoPagamentos', 'pagamentosMensais', 'liquidoFechamentos', 'composicaoLiquida']) text(id, '');
      return;
    }
    const {totais, meses, mesesEncerrados, mediaMensal, conferir} = pagamentos;
    const maior = Math.max(...meses.map(m => m.total));
    const melhores = meses.filter(m => m.total === maior).map(m => monthName(m.mes));
    const mediaAnual = mesesEncerrados === 12
      ? `<div class="media-ganhos">Média mensal de ganhos · ${money(mediaMensal)} · 12 meses</div>
        ${maior > 0 ? `<div class="media-ganhos">Maior valor mensal · ${melhores.join(', ')} · ${money(maior)}</div>` : ''}`
      : '';
    const resumo = [
      ['Total de ganhos em ' + data.ano, totais.total],
      ['Comissões pagas dos eventos', totais.comissoes],
      ['Bônus, ajudas e outros adicionais', totais.adicionais]
    ];
    el('resumoPagamentos').innerHTML = resumo.map(([label, value], i) =>
      `<div class="meta-item">
        <div class="k">${label}</div><div class="v">${money(value)}</div>
        ${i === 0 ? mediaAnual : ''}
      </div>`
    ).join('');
    detalharComissoesRegistradas(data.ano, pagamentos.comissoesRegistradas);
    renderLiquido(data.ano, pagamentos);
    text('avisoPagamentos', conferir ? 'Há lançamentos que precisam de conferência. Consulte o proprietário.' : '');
    const box = el('pagamentosMensais');
    const filtro = meses.filter(m => !month || m.mes === month);
    box.innerHTML = filtro.map(m => `
      <details class="pagamento-mes" ${month ? 'open' : ''}>
        <summary><span>${monthName(m.mes)}</span><strong>${money(m.total)}</strong></summary>
        <div class="pagamento-item">
          <span>Comissões pagas dos eventos</span><strong>${money(m.comissoes)}</strong>
        </div>
        ${m.itens.map(item => itemPagamento(item, m.mes)).join('')}
      </details>`).join('');
    preencherDescricoes(box, filtro.flatMap(m => m.itens));
    if (month) el('detalhesPagamentos').open = true;
  }

  function render(data, month) {
    renderPagamentos(data, month);
    renderResumo(data, month);
    renderGraficos(data, month);
    el('comparativoComercial').innerHTML = data.comparativo.map(item =>
      `<div class="meta-item"><div class="k">${item.ano} · ${item.eventos} eventos</div><div class="v">${money(item.contrato)}</div></div>`
    ).join('');
  }
  window.DashboardComercial = {render};
})();
