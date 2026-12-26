// Filtros adicionais da consulta por evento. O estado do BV continua a vir do servidor.
window.FiscalizacaoConsulta = (() => {
  const pendencias = ['EVENTO_OCORREU_SEM_RECEBIMENTO', 'EVENTO_OCORREU_RECEBIMENTO_PARCIAL'];
  const criticos = ['EVENTO_CANCELADO_COM_RECEBIMENTO', 'EVENTO_CANCELADO_COM_IMPACTO_FINANCEIRO',
    'EVENTO_QUITADO_COM_BV_PENDENTE', 'EVENTO_QUITADO_COM_NF_PENDENTE', 'BV_ORDEM_INCONSISTENTE',
    'DUPLICIDADE_BV_PROCESSADO', 'DUPLICIDADE_NF_PROCESSADO', 'DUPLICIDADE_FOLHA_PROCESSADA'];
  const normalizar = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function comissao(ev) {
    const status = ev.comissao?.status;
    if (!ev.comissao?.existe || status === 'NA') return '—';
    return ({AGUARDANDO:'Aguardando', PARCIAL:'Parcial', PENDENTE:'Pendente', QUITADO:'Quitada',
      OK:'Quitada', ERRO:'Divergência'})[status] || 'Conferir';
  }

  function filtrar(tipo, ev, alertas, divergencias, criticosAtivos) {
    const erro = ev.erro || divergencias.length > 0 || ev.comissao?.status === 'ERRO';
    const pendente = ev.comissao?.existe && ['PENDENTE','PARCIAL'].includes(ev.comissao.status);
    switch (tipo) {
      case 'CRITICOS': return !!erro || alertas.some(a => criticos.includes(a));
      case 'PENDENCIA_RECEBIMENTO': return pendencias.some(a => alertas.includes(a));
      case 'SEM_RECEBIMENTO': return alertas.includes(pendencias[0]);
      case 'RECEBIMENTO_PARCIAL': return alertas.includes(pendencias[1]);
      case 'COMISSAO_PENDENTE': return !!pendente;
      case 'COMISSAO_PROBLEMA': return ev.comissao?.status === 'ERRO' || alertas.some(a => a.startsWith('COMISSAO_') && a !== 'COMISSAO_PENDENTE' && a !== 'COMISSAO_NAO_PAGA_APOS_QUITACAO');
      case 'OK': return !erro && !pendente && !criticosAtivos && ev.status === 'ok' && !ev.bv?.pendente;
      default: return true;
    }
  }

  function tabela(eventos, formatarData, escapar, moeda, detalhes) {
    const linhas = eventos.map((ev, i) => {
      const estado = window.BVPagamento.situacao(ev);
      const aviso = estado === 'AGUARDANDO_RECEBIMENTO' ? 'BV · Não pagar' :
        estado === 'LIBERADO' ? 'BV liberado' : estado === 'CONFERIR' ? 'Conferir BV' :
        ev.erro ? 'Conferir' : ev.status === 'erro' || ev.comissao?.status === 'ERRO' ? 'Divergência' :
        ev.status === 'alerta' || ['PENDENTE','PARCIAL'].includes(ev.comissao?.status) ? 'Alerta' : 'OK';
      const classe = estado === 'AGUARDANDO_RECEBIMENTO' ? 'espera' : '';
      return `<tr>
        <td>${escapar(formatarData(ev.dataEvento))}</td>
        <td><button type="button" class="fiscal-evento-link" aria-expanded="false" aria-controls="fiscalDetalhe${i}">
          ${escapar(ev.nomeEvento || ev.idEvento)}<small>${escapar(ev.idEvento)}</small></button></td>
        <td>${escapar(ev.nomeContratante || '—')}</td>
        <td>${moeda.format(Number(ev.valorContrato || 0))}</td>
        <td>${moeda.format(Number(ev.totalRecebido || 0))}</td>
        <td>${moeda.format(Number(ev.valorPendente || 0))}</td>
        <td>${comissao(ev)}</td><td class="${classe}">${aviso}</td>
      </tr>
      <tr id="fiscalDetalhe${i}" hidden><td colspan="8">${detalhes(ev)}</td></tr>`;
    }).join('');
    return `<div class="fiscal-tabela"><table aria-label="Eventos financeiros">
      <thead><tr><th>Data</th><th>Evento</th><th>Contratante</th><th>Contrato</th><th>Recebido</th>
        <th>Pendente</th><th>Comissão</th><th>Situação</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  }

  return {filtrar, normalizar, tabela};
})();
