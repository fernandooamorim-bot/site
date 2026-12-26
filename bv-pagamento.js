// O servidor decide a elegibilidade. Uma resposta antiga ou incompleta exige atualização.
window.BVPagamento = (() => {
  const moeda = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
  const etiquetas = {
    AGUARDANDO_RECEBIMENTO:'BV aguardando recebimento · Não pagar',
    LIBERADO:'BV liberado para pagamento',
    CONFERIR:'Confira a ordem de BV antes de pagar',
    PAGO:'BV pago',
    SEM_BV:'Sem BV',
    CANCELADO:'Evento cancelado'
  };

  function situacao(evento) {
    const bv = evento?.bv || evento?.custos?.bv || {};
    const recebido = Number(evento?.valorRecebidoAteAgora ?? evento?.totalRecebido);
    const estado = evento?.situacaoBV || bv.situacao;
    if (String(evento?.statusGeral || evento?.statusEvento || '').toUpperCase() === 'CANCELADO') return 'CANCELADO';
    if (estado === 'LIBERADO' && !(recebido > 0)) return 'CONFERIR';
    if (estado && etiquetas[estado]) return estado;
    if (!evento) return 'INDISPONIVEL';
    if (String(bv.status || evento.statusBV || '').toUpperCase() === 'PROCESSADO') return 'PAGO';
    if (!(Number(bv.valor ?? evento.valorBV) > 0)) return 'SEM_BV';
    return recebido <= 0 ? 'AGUARDANDO_RECEBIMENTO' : 'INDISPONIVEL';
  }

  function podePagar(evento) {
    return situacao(evento) === 'LIBERADO' && evento.acoes?.podePagarBV === true;
  }

  function rotulo(evento) {
    return etiquetas[situacao(evento)] || 'Atualize o resumo financeiro antes de pagar.';
  }

  function aviso(evento) {
    const estado = situacao(evento);
    if (estado === 'SEM_BV' || estado === 'PAGO' || estado === 'CANCELADO') return '';
    const classe = estado === 'LIBERADO' ? 'liberado' : 'bloqueado';
    const recebido = Number(evento?.totalRecebido ?? evento?.valorRecebidoAteAgora);
    const valor = Number(evento?.bv?.valor ?? evento?.custos?.bv?.valor ?? evento?.valorBV);
    const detalhe = Number.isFinite(recebido) && Number.isFinite(valor)
      ? `BV previsto de ${moeda.format(valor)} · Recebido líquido de ${moeda.format(recebido)}` : '';
    return `<div class="bv-aviso ${classe}" role="status"><strong>${rotulo(evento)}</strong>
      <span>${detalhe}</span></div>`;
  }

  function formulario(resumo, proprietario, campos) {
    const estado = situacao(resumo);
    if (estado === 'LIBERADO') return aviso(resumo) + campos;
    if (estado !== 'AGUARDANDO_RECEBIMENTO') return `<p class="muted">${rotulo(resumo)}</p>`;
    const bloqueio = aviso(resumo) + '<p>O pagamento fica bloqueado até o evento ter recebimento líquido positivo.</p>';
    if (!proprietario || resumo.situacaoBV !== estado) return bloqueio;
    return bloqueio + `<details class="bv-excecao">
      <summary>Antecipação excepcional pelo proprietário</summary>
      <p>Use esta opção somente se decidiu antecipar o pagamento. A justificativa ficará no histórico da ordem de BV.</p>
      <label for="justificativaBV">Justificativa da antecipação</label>
      <textarea id="justificativaBV" minlength="10" maxlength="500" placeholder="Explique por que a antecipação foi autorizada"></textarea>
      ${campos}
    </details>`;
  }

  function autorizacao(resumo, proprietario, justificativa) {
    const estado = situacao(resumo);
    if (estado === 'LIBERADO') return {};
    if (estado !== 'AGUARDANDO_RECEBIMENTO' || !proprietario || resumo.situacaoBV !== estado) {
      throw new Error(rotulo(resumo));
    }
    const motivo = String(justificativa || '').trim().replace(/\s+/g,' ');
    if (motivo.length < 10 || motivo.length > 500 || !/[a-zA-ZÀ-ÿ]/.test(motivo)) {
      throw new Error('Informe o motivo da antecipação entre 10 e 500 caracteres.');
    }
    return {anteciparBV:'TRUE', justificativaBV:motivo};
  }

  return {situacao, podePagar, rotulo, aviso, formulario, autorizacao};
})();
