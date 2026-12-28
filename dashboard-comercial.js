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

  function renderPagamentos(data, month) {
    const pagamentos = data.vendedorVinculado && data.pagamentos;
    el('cardPagamentosVendedor').classList.toggle('hidden', !pagamentos);
    if (!pagamentos) {
      for (const id of ['resumoPagamentos', 'avisoPagamentos', 'pagamentosMensais', 'liquidoFechamentos']) text(id, '');
      return;
    }
    const {totais, meses, mesesEncerrados, mediaMensal, liquidoFechamentos, conferir} = pagamentos;
    const media = mesesEncerrados
      ? 'Média mensal ' + money(mediaMensal) + ' · ' + mesesEncerrados +
        (mesesEncerrados === 1 ? ' mês encerrado' : ' meses encerrados')
      : 'Média disponível após o primeiro mês encerrado';
    const resumo = [
      ['Total de ganhos em ' + data.ano, totais.total],
      ['Comissões pagas dos eventos', totais.comissoes],
      ['Bônus, ajudas e outros adicionais', totais.adicionais]
    ];
    el('resumoPagamentos').innerHTML = resumo.map(([label, value], i) =>
      `<div class="meta-item">
        <div class="k">${label}</div><div class="v">${money(value)}</div>
        ${i === 0 ? `<div class="media-ganhos">${media}</div>` : ''}
      </div>`
    ).join('');
    text('liquidoFechamentos', 'Líquido dos fechamentos de ' + data.ano + ' · ' + money(liquidoFechamentos));
    text('avisoPagamentos', conferir ? 'Há lançamentos que precisam de conferência. Consulte o proprietário.' : '');
    const box = el('pagamentosMensais');
    const filtro = meses.filter(m => !month || m.mes === month);
    box.innerHTML = filtro.map(m => `
      <details class="pagamento-mes" ${month ? 'open' : ''}>
        <summary><span>${monthName(m.mes)}</span><strong>${money(m.total)}</strong></summary>
        <div class="pagamento-item">
          <span>Comissões pagas dos eventos</span><strong>${money(m.comissoes)}</strong>
        </div>
        ${m.itens.map(item => `
          <div class="pagamento-item">
            <time>${String(item.dia).padStart(2,'0')}/${String(m.mes).padStart(2,'0')}</time>
            <span></span><strong>${money(item.valor)}</strong>
          </div>`).join('')}
      </details>`).join('');
    // Descrições vêm da planilha e entram como texto, inclusive quando contêm HTML.
    const labels = box.querySelectorAll('.pagamento-item time + span');
    filtro.flatMap(m => m.itens).forEach((item, i) => { labels[i].textContent = item.descricao; });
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
