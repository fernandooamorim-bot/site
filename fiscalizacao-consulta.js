// Filtros adicionais da consulta por evento. O estado do BV continua a vir do servidor.
window.FiscalizacaoConsulta = (() => {
  const pendencias = ['EVENTO_OCORREU_SEM_RECEBIMENTO', 'EVENTO_OCORREU_RECEBIMENTO_PARCIAL'];
  const criticos = ['EVENTO_CANCELADO_COM_RECEBIMENTO', 'EVENTO_CANCELADO_COM_IMPACTO_FINANCEIRO',
    'EVENTO_QUITADO_COM_BV_PENDENTE', 'EVENTO_QUITADO_COM_NF_PENDENTE', 'BV_ORDEM_INCONSISTENTE',
    'DUPLICIDADE_BV_PROCESSADO', 'DUPLICIDADE_NF_PROCESSADO', 'DUPLICIDADE_FOLHA_PROCESSADA'];
  const normalizar = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function comissao(ev, tipo) {
    const status = ev.comissao?.status;
    if (status === 'ERRO') return 'Divergência';
    if (!ev.comissao?.existe || status === 'NA') return '—';
    if (status === 'PARCIAL' || status === 'PENDENTE') {
      if (tipo !== 'COMISSAO_PENDENTE') return '—';
      return status === 'PARCIAL' ? 'Parcialmente gerada' : 'Pendente';
    }
    return ({AGUARDANDO:'Aguardando', QUITADO:'Quitada', OK:'Quitada'})[status] || 'Conferir';
  }

  function identificadores(eventos, formatarData) {
    const grupos = new Map();
    const resultado = new Map();
    for (const ev of eventos) {
      const titulo = normalizar(ev.nomeEvento).trim();
      if (!titulo) continue;
      const chave = formatarData(ev.dataEvento) + '|' + titulo;
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave).push(ev);
    }
    for (const grupo of grupos.values()) {
      if (grupo.length < 2) continue;
      const nomes = grupo.map(ev => normalizar(ev.nomeContratante).trim());
      const distintos = nomes.every(Boolean) && new Set(nomes).size === grupo.length;
      for (const ev of grupo) {
        resultado.set(ev.idEvento, distintos ? ev.nomeContratante : ev.idEvento);
      }
    }
    return resultado;
  }

  function filtrar(tipo, ev, alertas, divergencias, criticosAtivos) {
    const problemaComissao = ev.comissao?.status === 'ERRO' ||
      alertas.some(a => a.startsWith('COMISSAO_') && !['COMISSAO_PENDENTE','COMISSAO_NAO_PAGA_APOS_QUITACAO'].includes(a)) ||
      divergencias.some(d => d.includes('COMISSAO'));
    const erro = ev.erro || divergencias.length > 0 || problemaComissao;
    const pendente = ev.comissao?.existe && ['PENDENTE','PARCIAL'].includes(ev.comissao.status);
    switch (tipo) {
      case 'CRITICOS': return !!erro || alertas.some(a => criticos.includes(a));
      case 'PENDENCIA_RECEBIMENTO': return pendencias.some(a => alertas.includes(a));
      case 'SEM_RECEBIMENTO': return alertas.includes(pendencias[0]);
      case 'RECEBIMENTO_PARCIAL': return alertas.includes(pendencias[1]);
      case 'COMISSAO_PENDENTE': return !!pendente;
      case 'COMISSAO_PROBLEMA': return problemaComissao;
      case 'OK': return !erro && !criticosAtivos && !ev.bv?.pendente &&
        !['AGUARDANDO_RECEBIMENTO','CONFERIR','LIBERADO'].includes(window.BVPagamento.situacao(ev));
      default: return true;
    }
  }

  function tabela(eventos, formatarData, escapar, moeda, detalhes, tipo, classificar) {
    const linhas = eventos.map((ev, i) => {
      const estado = window.BVPagamento.situacao(ev);
      const fiscal = classificar(ev);
      const aviso = ev.erro ? 'Conferir' : fiscal.erro ? 'Divergência' :
        fiscal.alerta ? 'Alerta' : fiscal.regularizado ? 'Regularizado' : 'OK';
      const bv = estado === 'AGUARDANDO_RECEBIMENTO' ? 'BV · Não pagar' :
        estado === 'LIBERADO' ? 'BV liberado' : estado === 'CONFERIR' ? 'Conferir BV' : '';
      const situacao = bv && aviso !== 'OK' ? aviso + ' · ' + bv : bv || aviso;
      const classe = estado === 'AGUARDANDO_RECEBIMENTO' ? 'espera' : '';
      return `<tr class="fiscal-linha">
        <td>${escapar(formatarData(ev.dataEvento))}</td>
        <td><button type="button" class="fiscal-evento-link" aria-expanded="false" aria-controls="fiscalDetalhe${i}">
          ${escapar(ev.nomeEvento || ev.idEvento)}<small>${escapar(ev.idEvento)}</small></button></td>
        <td data-label="Contratante">${escapar(ev.nomeContratante || '—')}</td>
        <td data-label="Contrato">${moeda.format(Number(ev.valorContrato || 0))}</td>
        <td data-label="Recebido">${moeda.format(Number(ev.totalRecebido || 0))}</td>
        <td data-label="Pendente">${moeda.format(Number(ev.valorPendente || 0))}</td>
        <td data-label="Comissão">${comissao(ev, tipo)}</td>
        <td data-label="Situação" class="${classe}">${situacao}</td>
      </tr>
      <tr id="fiscalDetalhe${i}" hidden><td colspan="8">${detalhes(ev)}</td></tr>`;
    }).join('');
    return `<div class="fiscal-tabela" tabindex="0" role="region" aria-label="Consulta financeira por evento"><table aria-label="Eventos financeiros">
      <thead><tr><th>Data</th><th>Evento</th><th>Contratante</th><th>Contrato</th><th>Recebido</th>
        <th>Pendente</th><th>Comissão</th><th>Situação</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  }

  function agruparFolhas(pendentes) {
    const grupos = new Map();
    for (const folha of pendentes) {
      const id = String(folha.idEvento || '').trim();
      if (!id || !folha.id) continue;
      if (!grupos.has(id)) grupos.set(id, []);
      grupos.get(id).push(folha);
    }
    return grupos;
  }

  function acoes({id, dono, podePagarBV, bvValor, receber, folha, criarFolha, folhasConferidas, erro}) {
    const botao = (rotulo, icone, chamada, classe = 'secondary') =>
      `<button type="button" class="btn ${classe}" onclick="${chamada}">
        <i data-lucide="${icone}" aria-hidden="true"></i>${rotulo}
      </button>`;
    const botoes = [];
    if (erro) botoes.push(botao('Ver divergência', 'circle-alert', `abrirDialogoFiscal_('${id}','divergencia')`));
    if (dono && podePagarBV) {
      botoes.push(botao('Processar BV', 'hand-coins', `processarBVEventoFinanceiro_('${id}', ${bvValor})`, 'primary fiscal-bv-acao'));
    }
    if (dono && folha) {
      botoes.push(botao('Conferir folha', 'clipboard-check', `abrirDialogoFiscal_('${id}','folha')`, 'primary'));
    } else if (dono && criarFolha) {
      botoes.push(botao(folhasConferidas ? 'Criar folha' : 'Abrir folha', 'receipt-text', `abrirAcaoFiscal_('${id}','folha')`, 'primary'));
    }
    if (dono && receber) {
      botoes.push(botao('Receber', 'wallet', `abrirAcaoFiscal_('${id}','recebimento')`, 'primary'));
    }
    botoes.push(`<button type="button" class="btn secondary fiscal-mais" aria-haspopup="dialog"
      aria-expanded="false" aria-controls="acoesFiscal" onclick="abrirDialogoFiscal_('${id}','mais',this)">
      <i data-lucide="ellipsis" aria-hidden="true"></i>Mais ações
    </button>`);
    return `<div class="fiscal-actions">${botoes.join('')}</div>`;
  }

  function abrirMenu(dialogo, origem) {
    const controle = new AbortController();
    const opcoes = {signal: controle.signal, capture: true};
    const fechar = () => {
      controle.abort();
      origem.setAttribute('aria-expanded','false');
      if (dialogo.open) dialogo.close();
    };
    const fora = e => {
      if (!dialogo.contains(e.target) && !origem.contains(e.target)) fechar();
    };
    origem.setAttribute('aria-expanded','true');
    dialogo.addEventListener('close', () => {
      if (!dialogo.open) fechar();
    }, opcoes);
    dialogo.style.visibility = 'hidden';
    dialogo.show();
    const botao = origem.getBoundingClientRect();
    const margem = 12;
    const intervalo = 8;
    const acima = botao.top - margem - intervalo;
    const abaixo = window.innerHeight - botao.bottom - margem - intervalo;
    const subir = acima >= dialogo.offsetHeight || acima >= abaixo;
    dialogo.style.maxHeight = Math.max(0, subir ? acima : abaixo) + 'px';
    const esquerda = Math.max(margem, Math.min(botao.right - dialogo.offsetWidth,
      document.documentElement.clientWidth - dialogo.offsetWidth - margem));
    dialogo.style.left = esquerda + 'px';
    dialogo.style.top = (subir ? botao.top - dialogo.offsetHeight - intervalo : botao.bottom + intervalo) + 'px';
    dialogo.style.visibility = '';
    dialogo.querySelector('button').focus({preventScroll:true});
    document.addEventListener('pointerdown', fora, opcoes);
    document.addEventListener('focusin', fora, opcoes);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      fechar();
      origem.focus({preventScroll:true});
    }, opcoes);
    window.addEventListener('resize', fechar, opcoes);
    window.addEventListener('scroll', e => {
      if (e.target !== dialogo) fechar();
    }, opcoes);
  }

  function habilitarArraste(area) {
    let inicio = null;
    area.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button, a, input')) return;
      if (area.scrollWidth <= area.clientWidth) return;
      inicio = {x:e.clientX, scroll:area.scrollLeft};
    });
    area.addEventListener('pointermove', e => {
      if (!inicio || e.buttons !== 1) return;
      const distancia = inicio.x - e.clientX;
      if (!area.hasPointerCapture(e.pointerId)) {
        if (Math.abs(distancia) < 5) return;
        area.setPointerCapture(e.pointerId);
        area.classList.add('arrastando');
      }
      area.scrollLeft = inicio.scroll + distancia;
    });
    const finalizar = () => {
      inicio = null;
      area.classList.remove('arrastando');
    };
    for (const evento of ['pointerup','pointercancel','pointerleave','lostpointercapture']) {
      area.addEventListener(evento, finalizar);
    }
  }

  return {filtrar, normalizar, tabela, comissao, identificadores, habilitarArraste, agruparFolhas, acoes, abrirMenu};
})();
