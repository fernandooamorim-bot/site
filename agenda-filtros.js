// Consultas sobre a lista já autorizada. Datas da Agenda são dias de calendário locais.
window.AgendaFiltros = (() => {
  const normalizar = valor => String(valor ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  const indice = new WeakMap();

  function pesquisar(evento, termo) {
    if (!indice.has(evento)) {
      indice.set(evento, normalizar([evento.id, evento.nomeEvento, evento.nomeEventoProprio,
        evento.tipoEvento, evento.contratante, evento.local, evento.projeto].join(' ')));
    }
    return indice.get(evento).includes(termo);
  }

  function intervalo(evento, inicio, fim, parse) {
    const data = parse(evento.data);
    if (!data) return false;
    const termino = parse(evento.dataFim) || data;
    return (!inicio || termino >= inicio) && (!fim || data <= fim);
  }

  function periodo(tipo, hoje) {
    const ano = hoje.getFullYear();
    const mes = hoje.getMonth();
    const dia = hoje.getDate();
    if (tipo === 'hoje') return [hoje, new Date(ano, mes, dia, 23, 59, 59)];
    if (tipo === 'proximos7') return [hoje, new Date(ano, mes, dia + 6, 23, 59, 59)];
    if (tipo === 'proximos') return [hoje, null];
    if (tipo === 'mesAtual') return [new Date(ano, mes, 1), new Date(ano, mes + 1, 0, 23, 59, 59)];
    if (/^ano_\d{4}$/.test(tipo)) {
      const n = Number(tipo.slice(4));
      return [new Date(n, 0, 1), new Date(n, 11, 31, 23, 59, 59)];
    }
    return null;
  }

  function inicioHistorico(config, hoje = new Date()) {
    const raw = String(config?.AGENDA_PASSADO_DIAS_BOOT ?? '').trim();
    const dias = raw && Number(raw) >= 0 && Number(raw) <= 3650 ? Math.floor(Number(raw)) : 90;
    return new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias);
  }

  // O endpoint por dia entrega apenas dados operacionais. A auditoria usa o ID original.
  async function consultarDia(dia, api) {
    const registros = await api('buscarEventosPorData', {data:dia});
    if (!Array.isArray(registros)) throw new Error('Consulta indisponível');
    return registros.map(e => ({
      id:e.id, tipo:e.tipoRegistro, data:e.data, dataFim:e.dataFim, hora:e.hora,
      duracao:e.duracao, tipoEvento:e.tipoEvento, nomeEvento:e.nomeEvento,
      nomeEventoProprio:e.nomeEventoProprio, contratante:e.nomeContratante,
      local:e.nomeLocal, observacoes:e.observacoes, consultaHistorica:true,
      compromissoPessoalOcupado:e.compromissoPessoalOcupado
    }));
  }

  return {normalizar, pesquisar, intervalo, periodo, inicioHistorico, consultarDia};
})();
