(() => {
  'use strict';

  const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const CACHE_PREFIX = 'dashboard:v2beta:3';
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const state = { data: null, month: 0, eventLimit: 12, user: null, loading: false };

  const $ = (id) => document.getElementById(id);
  const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(number(value));
  const moneyExact = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(number(value));
  const pct = (value, digits = 0) => `${number(value).toFixed(digits).replace('.', ',')}%`;
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  const dateValue = (value) => { const date = new Date(number(value)); return Number.isNaN(date.getTime()) ? null : date; };
  const dateText = (value) => { const date = dateValue(value); return date ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date).replace('.', '') : 'Sem data'; };
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

  function setText(id, value) { const element = $(id); if (element) element.textContent = value; }
  function setLoading(active) {
    state.loading = active;
    for (const id of ['yearFilter','typeFilter','projectFilter','refreshButton']) $(id).disabled = active;
    $('refreshButton').classList.toggle('is-loading', active);
    if (!state.data || !active) $('loadingOverlay').classList.toggle('hidden', !active);
  }
  function toast(message, error = false) {
    const element = $('toast');
    element.textContent = message;
    element.className = `toast show${error ? ' error' : ''}`;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { element.className = 'toast'; }, 3600);
  }

  function cacheKey(year) {
    const email = normalize(localStorage.getItem('auth_email')) || 'sem-email';
    const profile = normalize(localStorage.getItem('auth_perfil')) || 'sem-perfil';
    return `${CACHE_PREFIX}:${email}:${profile}:${year}:${normalize($('typeFilter')?.value)}:${normalize($('projectFilter')?.value)}`;
  }
  function readCache(year) {
    try {
      const payload = JSON.parse(localStorage.getItem(cacheKey(year)) || 'null');
      if (!payload || Date.now() - number(payload.savedAt) > CACHE_TTL_MS) return null;
      return payload.data || null;
    } catch (_) { return null; }
  }
  function saveCache(year, data) {
    try { localStorage.setItem(cacheKey(year), JSON.stringify({ savedAt: Date.now(), data })); } catch (_) {}
  }

  function profileAllowed(user) {
    const profile = normalize(user?.perfil || user?.PERFIL || localStorage.getItem('auth_perfil'));
    return !['musico', 'producao'].includes(profile);
  }
  function fillProfile(user) {
    const name = String(user?.nome || user?.NOME || localStorage.getItem('auth_nome') || 'Usuário').trim();
    const role = String(user?.perfil || user?.PERFIL || localStorage.getItem('auth_perfil') || 'Acesso executivo').trim();
    const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0] || '').join('').toUpperCase();
    setText('profileName', name.split(' ')[0]);
    setText('profileRole', role);
    setText('profileAvatar', initials || 'FA');
  }

  function monthOptions() {
    $('monthFilter').insertAdjacentHTML('beforeend', MONTHS.map((month, index) => `<option value="${index + 1}">${month}</option>`).join(''));
  }
  function yearOptions(years = []) {
    const current = Number($('yearFilter').value) || new Date().getFullYear();
    const options = new Set([...years.map(Number), current, new Date().getFullYear()]);
    $('yearFilter').innerHTML = [...options].filter(Boolean).sort((a, b) => b - a).map((year) => `<option value="${year}"${year === current ? ' selected' : ''}>${year}</option>`).join('');
  }
  function filterOptions(id, values = []) {
    const select = $(id);
    if (!select) return;
    const selected = select.value;
    const valid = new Set(values.filter(Boolean));
    select.innerHTML = `<option value="">Todos</option>${[...valid].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')).map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}`;
    select.value = valid.has(selected) ? selected : '';
  }

  function sliceData() {
    const data = state.data || {};
    const month = state.month;
    const monthBucket = (data.mensal || []).find((item) => number(item.mes) === month);
    if (!month || !monthBucket) return { totals: data.totais || {}, events: data.eventos || [], risks: data.riscos || [], sellers: data.vendedores || [], monthly: data.mensal || [], isMonth: false };
    const events = (data.eventos || []).filter((event) => dateValue(event.dataEvento)?.getMonth() + 1 === month);
    const risks = (data.riscos || []).filter((risk) => dateValue(risk.dataEvento)?.getMonth() + 1 === month);
    const sellerMap = new Map();
    events.forEach((event) => {
      const key = event.nomeVendedor || 'Sem vendedor';
      const seller = sellerMap.get(key) || { nomeVendedor: key, eventos: 0, prevista: 0, paga: 0, aPagar: 0, futura: 0 };
      if (!event.cancelado) seller.eventos++;
      seller.prevista += number(event.comissaoPrevista);
      seller.paga += number(event.comissaoPaga);
      seller.aPagar += number(event.comissaoAPagar);
      if (event.futuro) seller.futura += number(event.comissaoAPagar);
      sellerMap.set(key, seller);
    });
    return {
      totals: {
        eventos: monthBucket.eventos,
        eventosFuturos: events.filter((event) => event.futuro).length,
        contratado: monthBucket.contratado,
        recebido: monthBucket.recebido,
        recebidoCancelados: monthBucket.recebidoCancelados,
        aReceber: monthBucket.aReceber,
        comissaoPrevista: monthBucket.comissaoPrevista,
        comissaoPaga: monthBucket.comissaoPaga,
        comissaoAPagar: monthBucket.comissaoAPagar,
        comissaoFutura: events.filter((event) => event.futuro).reduce((sum, event) => sum + number(event.comissaoAPagar), 0),
        comissaoProximos90Dias: events.filter((event) => {
          const eventDate = dateValue(event.dataEvento);
          return event.futuro && eventDate && eventDate.getTime() <= Date.now() + 90 * 86400000;
        }).reduce((sum, event) => sum + number(event.comissaoAPagar), 0),
        outrasSaidasPagas: monthBucket.outrasSaidasPagas,
        saidasPagas: monthBucket.saidasPagas,
        resultadoCaixa: monthBucket.resultadoCaixa,
        saldoProjetadoEventos: monthBucket.saldoProjetadoEvento
      },
      events, risks, sellers: [...sellerMap.values()].sort((a, b) => b.aPagar - a.aPagar), monthly: data.mensal || [], isMonth: true
    };
  }

  function renderMetrics(view, caixa) {
    const totals = view.totals;
    const formatoCaixa = caixa ? moneyExact : money;
    const receivedRate = totals.contratado > 0 ? (totals.recebido - number(totals.recebidoCancelados)) / totals.contratado * 100 : 0;
    const outstandingRate = totals.contratado > 0 ? number(totals.aReceber) / totals.contratado * 100 : null;
    const commissionRate = totals.contratado > 0 ? totals.comissaoPrevista / totals.contratado * 100 : 0;
    const paidRate = totals.comissaoPrevista > 0 ? totals.comissaoPaga / totals.comissaoPrevista * 100 : 0;
    const variation = state.data?.comparativo?.variacoes?.contratadoPct;
    setText('metricContracted', money(totals.contratado));
    setText('metricContractedSub', `${number(totals.eventos)} eventos no ${view.isMonth ? 'mês' : 'período'}`);
    setText('metricContractedTrend', !view.isMonth && variation !== null && variation !== undefined ? `${variation >= 0 ? '↑' : '↓'} ${pct(Math.abs(variation), 1)} versus ano anterior` : 'Base: contratos dos eventos');
    setText('metricReceived', formatoCaixa(caixa?.entradas ?? totals.recebido));
    setText('metricReceivedSub', caixa ? `Por movimentação · ${moneyExact(totals.recebido)} dos eventos do período · ${pct(receivedRate, 1)} dos ativos · ${money(totals.recebidoCancelados)} retidos` : `${pct(receivedRate, 1)} dos contratos ativos · ${money(totals.recebidoCancelados)} de cancelamentos`);
    $('receivedProgress').hidden = !!caixa;
    $('receivedProgress').style.width = `${Math.min(100, Math.max(0, receivedRate))}%`;
    setText('metricReceivable', money(totals.aReceber));
    setText('metricReceivableSub', outstandingRate === null ? 'Sem contratos no recorte' : `${pct(outstandingRate, 1)} do contratado em aberto`);
    setText('metricFutureEvents', `${number(totals.eventosFuturos)} eventos futuros`);
    setText('metricCommission', money(totals.comissaoPrevista));
    setText('metricCommissionRate', `Taxa efetiva prevista: ${pct(commissionRate, 2)}`);
    setText('metricCommissionDue', money(totals.comissaoAPagar));
    setText('metricCommissionDueSub', `${pct(paidRate, 1)} da previsão já paga`);
    setText('metricCommission90', `${money(totals.comissaoProximos90Dias)} nos próximos 90 dias`);
    const resultado = caixa?.resultado ?? totals.resultadoCaixa;
    setText('metricResult', formatoCaixa(resultado));
    setText('metricResultBase', caixa ? 'Após despesas e investimentos' : 'Somente eventos');
    setText('metricResultSub', `${formatoCaixa(caixa?.saidas ?? totals.saidasPagas)} em saídas`);
    $('metricResult').style.color = number(resultado) < 0 ? 'var(--coral)' : '';

    const coverage = totals.comissaoAPagar > 0 ? totals.recebido / totals.comissaoAPagar : null;
    setText('insightCoverage', coverage === null ? 'Sem comissão em aberto' : `${coverage.toFixed(1).replace('.', ',')}×`);
    setText('insightCoverageText', coverage === null ? 'Nenhuma comissão pendente no recorte.' : 'Recebido acumulado para cada R$ 1 de comissão pendente.');
    setText('insightProjected', money(totals.saldoProjetadoEventos));
    setText('insightRisks', `${view.risks.length} ${view.risks.length === 1 ? 'alerta' : 'alertas'}`);
    setText('insightRisksText', view.risks.some((risk) => risk.severidade === 'CRITICO') ? 'Há divergências críticas para conferência.' : 'Sem divergência crítica no recorte.');
  }

  function renderMonthly(view) {
    const monthly = view.monthly;
    const max = Math.max(1, ...monthly.flatMap((month) => [number(month.contratado), number(month.recebido), number(month.comissaoPrevista)]));
    $('monthlyChart').innerHTML = monthly.map((month) => {
      const label = MONTHS[number(month.mes) - 1];
      const heights = [month.contratado, month.recebido, month.comissaoPrevista].map((value) => Math.max(value > 0 ? 2 : 0, number(value) / max * 100));
      return `<div class="month-column" tabindex="0" data-month="${label}" data-month-value="${number(month.mes)}">
        <i class="month-bar" style="--height:${heights[0]}%"></i><i class="month-bar received" style="--height:${heights[1]}%"></i><i class="month-bar commission" style="--height:${heights[2]}%"></i>
        <div class="month-tooltip"><strong>${label} • ${number(month.eventos)} eventos</strong><span>Vendido <b>${money(month.contratado)}</b></span><span>Recebido <b>${money(month.recebido)}</b></span><span>Comissão <b>${money(month.comissaoPrevista)}</b></span></div>
      </div>`;
    }).join('');
    const strongest = [...monthly].sort((a, b) => number(b.contratado) - number(a.contratado))[0];
    setText('chartHighlight', strongest?.contratado > 0 ? `${MONTHS[strongest.mes - 1]} concentra o maior valor vendido: ${money(strongest.contratado)}` : 'Ainda não há valores para este período.');
    $('monthlyChart').querySelectorAll('.month-column').forEach((column) => column.addEventListener('click', () => {
      $('monthFilter').value = column.dataset.monthValue;
      state.month = number(column.dataset.monthValue);
      state.eventLimit = 12;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  }

  function renderProjection(view) {
    const futureEvents = view.events.filter((event) => event.futuro);
    const futureTotal = futureEvents.reduce((sum, event) => sum + number(event.comissaoAPagar), 0);
    setText('futureCommission', money(futureTotal));
    setText('futureCommissionCount', `${futureEvents.length} eventos futuros com compromissos no recorte`);
    const monthMap = new Map();
    futureEvents.forEach((event) => {
      const month = dateValue(event.dataEvento)?.getMonth() + 1;
      if (!month) return;
      const item = monthMap.get(month) || { mes: month, value: 0, events: 0 };
      item.value += number(event.comissaoAPagar);
      item.events++;
      monthMap.set(month, item);
    });
    const futureMonths = [...monthMap.values()].filter((month) => month.value > 0).sort((a, b) => a.mes - b.mes).slice(0, 6);
    const max = Math.max(1, ...futureMonths.map((month) => month.value));
    $('projectionList').innerHTML = futureMonths.length ? futureMonths.map((month) => `<div class="projection-row"><span>${MONTHS[month.mes - 1]}</span><div class="projection-track"><i style="--width:${month.value / max * 100}%"></i></div><strong>${money(month.value)}</strong></div>`).join('') : '<div class="empty-state">Nenhum compromisso de comissão no recorte.</div>';
  }

  function renderCommission(view) {
    const totals = view.totals;
    const paidPct = totals.comissaoPrevista > 0 ? Math.min(100, totals.comissaoPaga / totals.comissaoPrevista * 100) : 0;
    $('commissionDonut').style.setProperty('--paid', `${paidPct * 3.6}deg`);
    setText('commissionDonutPct', pct(paidPct));
    setText('commissionExpected', money(totals.comissaoPrevista));
    setText('commissionPaid', money(totals.comissaoPaga));
    setText('commissionPending', money(totals.comissaoAPagar));
    setText('commissionHealth', totals.comissaoAPagar > 0 ? `${pct(paidPct, 1)} do compromisso já foi processado. Permanecem ${money(totals.comissaoAPagar)} previstos para fechamento.` : 'Todos os compromissos previstos no recorte estão processados ou não há comissão configurada.');
    setText('sellerCount', `${view.sellers.length} vendedores`);
    const max = Math.max(1, ...view.sellers.map((seller) => number(seller.prevista)));
    $('sellerList').innerHTML = view.sellers.length ? view.sellers.slice(0, 8).map((seller) => `<div class="seller-row">
      <div class="seller-name"><strong>${esc(seller.nomeVendedor)}</strong><small>${number(seller.eventos)} eventos</small></div>
      <div class="seller-bar"><i style="--width:${number(seller.prevista) / max * 100}%"></i></div>
      <div class="seller-value"><small>Previsto</small><strong>${money(seller.prevista)}</strong></div>
      <div class="seller-value"><small>A pagar</small><strong>${money(seller.aPagar)}</strong></div>
    </div>`).join('') : '<div class="empty-state">Nenhuma comissão por vendedor no recorte.</div>';
  }

  function riskLabel(type) {
    return ({
      COMISSAO_SEM_CONFIGURACAO: 'Comissão sem configuração',
      COMISSAO_PAGA_ACIMA_DA_PREVISAO: 'Comissão paga acima da previsão',
      COMISSAO_GERADA_ACIMA_DA_PREVISAO: 'Comissão gerada acima da previsão',
      EVENTO_PROXIMO_COM_SALDO_A_RECEBER: 'Evento próximo com saldo a receber'
    })[type] || 'Conferência financeira necessária';
  }
  function renderRisks(view) {
    setText('riskCount', view.risks.length);
    $('riskList').innerHTML = view.risks.length ? view.risks.slice(0, 7).map((risk) => `<div class="risk-row ${risk.severidade === 'CRITICO' ? 'critical' : ''}"><span class="risk-marker"></span><div class="risk-copy"><strong>${esc(riskLabel(risk.tipo))}</strong><p>${esc(risk.nomeEvento)} • ${dateText(risk.dataEvento)}</p></div><span class="risk-value">${money(risk.valor)}</span></div>`).join('') : '<div class="empty-state">Nenhum risco priorizado neste recorte.</div>';

    const q = state.data?.qualidade || {};
    const structural = number(q.eventosSemConfiguracaoComissao) + number(q.eventosComComissaoPagaAcimaPrevista) + number(q.eventosComComissaoGeradaAcimaPrevista);
    const total = Math.max(1, number(state.data?.totais?.eventos));
    const score = Math.max(0, (1 - structural / total) * 100);
    setText('qualityScore', pct(score));
    $('qualityList').innerHTML = [
      ['Sem configuração de comissão', q.eventosSemConfiguracaoComissao],
      ['Pago acima do previsto', q.eventosComComissaoPagaAcimaPrevista],
      ['Gerado acima do previsto', q.eventosComComissaoGeradaAcimaPrevista],
      ['Recebimento por espelho legado', q.eventosComFallbackRecebido]
    ].map(([label, value]) => `<div class="quality-row"><span>${esc(label)}</span><strong>${number(value)}</strong></div>`).join('');
    const premises = state.data?.premissas || {};
    $('premisesBox').innerHTML = Object.values(premises).map((text) => `<div>• ${esc(text)}</div>`).join('');
  }

  function filteredEvents(view) {
    const query = normalize($('eventSearch').value);
    return view.events.filter((event) => !query || normalize(`${event.nomeEvento} ${event.nomeVendedor}`).includes(query));
  }
  function renderEvents(view) {
    const events = filteredEvents(view);
    const visible = events.slice(0, state.eventLimit);
    $('eventsTableBody').innerHTML = visible.length ? visible.map((event) => `<tr>
      <td><div class="event-cell"><strong>${esc(event.nomeEvento)}</strong><small>${dateText(event.dataEvento)} • ${event.cancelado ? 'Cancelado · financeiro preservado' : (event.futuro ? 'Futuro' : 'Realizado')}</small></div></td>
      <td>${esc(event.nomeVendedor)}</td><td class="number">${moneyExact(event.valorTotal)}</td><td class="number">${moneyExact(event.aReceber)}</td><td class="number">${moneyExact(event.comissaoPrevista)}</td><td class="number ${number(event.comissaoAPagar) > 0 ? 'money-due' : ''}">${moneyExact(event.comissaoAPagar)}</td>
    </tr>`).join('') : '<tr><td colspan="6"><div class="empty-state">Nenhum evento encontrado.</div></td></tr>';
    setText('eventsCount', `${Math.min(visible.length, events.length)} de ${events.length} eventos`);
    $('showMoreEvents').hidden = visible.length >= events.length;
  }

  function renderMicroList(id, rows, value, suffix = '') {
    const target = $(id);
    if (!target) return;
    const max = Math.max(1, ...(rows || []).map((item) => number(item[value])));
    target.innerHTML = rows?.length ? rows.slice(0, 5).map((item) => `<div class="micro-row"><div><strong>${esc(item.nome)}</strong><small>${number(item.eventos)} eventos${suffix}</small></div><div class="micro-track"><i style="--width:${number(item[value]) / max * 100}%"></i></div><strong>${money(item[value])}</strong></div>`).join('') : '<div class="empty-state">Sem base suficiente neste recorte.</div>';
  }
  function auditRows() {
    const analysis = state.data?.analise || {};
    const view = $('auditView')?.value || 'TODOS';
    return (analysis.auditoria || []).filter((item) => {
      if (state.month && number(item.mes) !== state.month) return false;
      return view === 'TODOS' || (view === 'FUTUROS' ? item.futuro : !item.futuro);
    });
  }
  function renderAdvanced() {
    const analysis = state.data?.analise || {};
    const meta = analysis.meta || {};
    const operation = analysis.operacao || {};
    const progress = number(meta.alvo) > 0 ? number(meta.realizado) / number(meta.alvo) * 100 : 0;
    setText('metaPercent', number(meta.alvo) > 0 ? pct(progress, 1) : 'Sem base');
    setText('metaGap', number(meta.alvo) > 0 ? (number(meta.falta) > 0 ? `${money(meta.falta)} para a meta` : 'Meta atingida') : 'Meta sem histórico');
    $('metaProgress').style.width = `${Math.min(100, Math.max(0, progress))}%`;
    setText('metaTarget', money(meta.alvo));
    setText('ticketAverage', money(operation.ticketMedio));
    setText('executedEvents', `${number(operation.realizados?.eventos)} realizados`);
    renderMicroList('typeSegments', analysis.segmentos?.tipos || [], 'contratado');
    renderMicroList('ceremonialistList', analysis.cerimonialistas || [], 'contratado');

    const folha = analysis.folha || {};
    setText('folhaSample', `${number(folha.eventosBase)} folhas processadas`);
    setText('folhaAverage', money(folha.mediaGlobal));
    setText('folhaForecast', money(folha.estimativaFutura));
    setText('folhaForecastSub', `${number(folha.eventosEstimados)} eventos futuros sem folha processada`);
    renderMicroList('folhaByType', folha.porTipo || [], 'media', ' na amostra');

    const formation = analysis.formacaoAgenda?.meses || [];
    const preferredMonth = state.month || formation.find((item) => number(item.mes) >= new Date().getMonth() + 1 && number(item.eventosAtuais) === 0)?.mes || new Date().getMonth() + 1;
    const selected = formation.find((item) => number(item.mes) === number(preferredMonth)) || {};
    const leadMessage = selected.medianaDias !== null && selected.medianaDias !== undefined
      ? `${MONTHS[number(selected.mes) - 1]} tem ${number(selected.eventosAtuais)} eventos no recorte. Historicamente, eventos desse mês foram fechados com mediana de ${selected.medianaDias} dias de antecedência (${number(selected.amostraHistorica)} casos).`
      : `${MONTHS[number(selected.mes) - 1] || 'Este mês'} tem ${number(selected.eventosAtuais) || 'nenhum'} evento no recorte e ainda não possui amostra histórica confiável de antecedência.`;
    setText('leadtimeNarrative', leadMessage);
    $('leadtimeGrid').innerHTML = formation.map((item) => `<div class="leadtime-cell ${number(item.mes) === number(selected.mes) ? 'selected' : ''}"><strong>${MONTHS[number(item.mes) - 1]}</strong><span>${item.medianaDias === null || item.medianaDias === undefined ? '—' : `${item.medianaDias}d`}</span><small>${number(item.eventosAtuais)} atuais · ${number(item.amostraHistorica)} base</small></div>`).join('');

    const rows = auditRows();
    const contract = rows.reduce((sum, item) => sum + number(item.valorContrato), 0);
    const profit = rows.reduce((sum, item) => sum + number(item.lucroProjetado), 0);
    const pending = rows.reduce((sum, item) => sum + number(item.provisoes), 0);
    $('auditSummary').innerHTML = `<div><small>Eventos</small><strong>${rows.length}</strong></div><div><small>Contratado</small><strong>${money(contract)}</strong></div><div><small>Provisões</small><strong>${money(pending)}</strong></div><div><small>Lucro projetado</small><strong>${money(profit)}</strong></div>`;
    $('auditTableBody').innerHTML = rows.length ? rows.map((item) => `<tr><td><div class="event-cell"><strong>${esc(item.nomeEvento)}</strong><small>${dateText(item.dataEvento)} · ${esc(item.tipoEvento)}</small></div></td><td class="number">${moneyExact(item.valorContrato)}</td><td class="number">${moneyExact(item.recebido)}</td><td class="number">${moneyExact(item.custosPagos)}</td><td class="number">${moneyExact(item.provisoes)}</td><td class="number">${moneyExact(item.lucroProjetado)}</td><td class="number">${item.margemProjetada === null ? '—' : pct(item.margemProjetada, 1)}</td><td>${item.futuro ? '<span class="info-tag">Futuro</span>' : '<span class="info-tag">Ocorrido</span>'}</td></tr>`).join('') : '<tr><td colspan="8"><div class="empty-state">Nenhum evento para esta visão.</div></td></tr>';

    const funnel = analysis.funil || {};
    const funnelRows = [['Eventos', funnel.eventos], ['Reservas', funnel.reservas], ['Reuniões', funnel.reunioes], ['Bloqueios', funnel.bloqueios]];
    const funnelMax = Math.max(1, ...funnelRows.map(([, value]) => number(value)));
    $('funnelList').innerHTML = funnelRows.map(([label, value]) => `<div class="funnel-row"><span>${label}</span><div class="micro-track"><i style="--width:${number(value) / funnelMax * 100}%"></i></div><strong>${number(value)}</strong></div>`).join('');
    const narratives = [
      number(folha.eventosEstimados) ? `Folha: ${money(folha.estimativaFutura)} é uma estimativa para ${number(folha.eventosEstimados)} eventos futuros, calculada somente sobre folhas processadas.` : 'Folha: ainda não há eventos futuros com base histórica suficiente para estimativa.',
      number(meta.alvo) ? `Meta: ${pct(progress, 1)} do alvo anual; ${number(meta.falta) > 0 ? `${money(meta.falta)} ainda necessários.` : 'alvo alcançado.'}` : 'Meta: configure histórico e percentual para habilitar a comparação.',
      analysis.formacaoAgenda?.observacao || ''
    ].filter(Boolean);
    $('narrativeList').innerHTML = narratives.map((item) => `<div class="narrative-row"><span>✦</span><p>${esc(item)}</p></div>`).join('');
  }

  function render() {
    if (!state.data) return;
    const geral = SaidasAgenda.recorte(state.financeiro, state.month);
    const caixa = state.filtrado ? null : geral;
    const view = sliceData();
    renderMetrics(view, caixa);
    renderMonthly(view);
    renderProjection(view);
    renderCommission(view);
    renderRisks(view);
    renderAdvanced();
    renderEvents(view);
    window.DashboardV2Intelligence?.render(state.data, { month: state.month, caixa, geral, filtrado:state.filtrado });
  }

  async function loadDashboard(force = false) {
    if (state.loading) return;
    const year = Number($('yearFilter').value) || new Date().getFullYear();
    setLoading(true);
    setText('dataStatus', force ? 'Atualizando dados financeiros…' : 'Carregando visão executiva…');
    try {
      const financeiro = SaidasAgenda.carregar(year).catch(() => null);
      const filtrado = Boolean($('typeFilter').value || $('projectFilter').value);
      const cacheLocal = !force ? readCache(year) : null;
      let data;
      let source = 'dados atualizados';
      try {
        data = await Auth.apiCall('obterDashboardGestaoV2', { ano: year, incluirCancelados: false, tipoEvento: $('typeFilter').value, projeto: $('projectFilter').value, forceRefresh: force });
        if (!data?.sucesso) throw new Error(data?.mensagem || 'Resposta inválida do dashboard');
        saveCache(year, data);
      } catch (requestError) {
        if (!cacheLocal) throw requestError;
        data = cacheLocal;
        source = 'cache local (sem conexão)';
      }
      state.financeiro = await financeiro;
      state.filtrado = filtrado;
      state.data = data;
      yearOptions([...(data.anosDisponiveis || []), ...(state.financeiro?.anos || [])]);
      filterOptions('typeFilter', data.analise?.filtros?.tipos || []);
      filterOptions('projectFilter', data.analise?.filtros?.projetos || []);
      $('yearFilter').value = String(data.ano || year);
      render();
      setText('dataStatus', `Visão de ${data.ano} • ${source}`);
      setText('dataTimestamp', `Gerado ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(number(data.geradoEm) || Date.now()))}`);
      if (force) toast('Dashboard atualizado com sucesso.');
    } catch (error) {
      console.error('[DashboardV2]', error);
      setText('dataStatus', 'Não foi possível carregar a visão executiva.');
      toast('Falha ao carregar o Dashboard 2.0. Tente atualizar novamente.', true);
      if (!state.data) $('loadingOverlay').innerHTML = '<strong>Não foi possível carregar</strong><p>Confira sua conexão e tente novamente.</p><button class="refresh-button" type="button" onclick="location.reload()">Tentar novamente</button>';
    } finally { setLoading(false); }
  }

  function bindEvents() {
    $('refreshButton').addEventListener('click', () => loadDashboard(true));
    $('yearFilter').addEventListener('change', () => { state.month = 0; $('monthFilter').value = '0'; state.eventLimit = 12; loadDashboard(false); });
    $('monthFilter').addEventListener('change', (event) => { state.month = number(event.target.value); state.eventLimit = 12; render(); });
    ['typeFilter', 'projectFilter'].forEach((id) => $(id).addEventListener('change', () => { state.month = 0; $('monthFilter').value = '0'; state.eventLimit = 12; loadDashboard(false); }));
    $('eventSearch').addEventListener('input', () => { state.eventLimit = 12; renderEvents(sliceData()); });
    $('showMoreEvents').addEventListener('click', () => { state.eventLimit += 12; renderEvents(sliceData()); });
    $('togglePremises').addEventListener('click', () => { const box = $('premisesBox'); box.hidden = !box.hidden; $('togglePremises').firstChild.textContent = box.hidden ? 'Ver premissas dos cálculos ' : 'Ocultar premissas '; });
    $('auditView').addEventListener('change', renderAdvanced);
    $('toggleAudit').addEventListener('click', () => { const detail = $('auditDetail'); detail.hidden = !detail.hidden; $('toggleAudit').textContent = detail.hidden ? 'Ver auditoria' : 'Ocultar auditoria'; });
    $('logoutButton').addEventListener('click', () => Auth.logout());
    document.querySelectorAll('.mobile-nav a').forEach((link) => link.addEventListener('click', () => { document.querySelectorAll('.mobile-nav a').forEach((item) => item.classList.remove('active')); link.classList.add('active'); }));
  }

  async function init() {
    monthOptions();
    yearOptions([new Date().getFullYear()]);
    bindEvents();
    try {
      const auth = await Auth.apiCall('verificarUsuario');
      if (!auth?.ok || !profileAllowed(auth.user)) throw new Error('FORBIDDEN_DASHBOARD');
      state.user = auth.user;
      fillProfile(auth.user);
      await loadDashboard(false);
    } catch (error) {
      console.error('[DashboardV2Auth]', error);
      Auth.clearAuthStorage?.();
      location.href = 'index.html?menu=1';
    }
  }

  window.addEventListener('DOMContentLoaded', init);
})();
