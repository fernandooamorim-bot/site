// Apresentação da Central. As decisões de pagamento vêm do resumo financeiro.
window.CentralResumo = (() => {
  const reais = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
  const moeda = valor => reais.format(Number(valor || 0));
  const icone = nome => `<i data-lucide="${nome}" aria-hidden="true"></i>`;
  const texto = valor => String(valor ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

  function indicador(nome, valor) {
    return `<div class="rf-kpi"><div class="k">${nome}</div><div class="v">${valor}</div></div>`;
  }

  function evento(dados) {
    const {nome, contratante, total, recebido, pendente, status, acima, aviso} = dados;
    const percentual = total > 0 ? Math.min(100, Math.max(0, recebido / total * 100)) : 0;
    return `<div class="rf-head">
      <strong>${texto(nome)}</strong>
      <span>Contratante · ${texto(contratante)}</span>
    </div>
    ${aviso}
    <div class="rf-grid">
      ${indicador('Valor total',moeda(total))}
      ${indicador('Recebido',moeda(recebido))}
      ${indicador('Em aberto',moeda(pendente))}
      ${indicador('Status',texto(status))}
    </div>
    <div class="rf-progress" role="progressbar" aria-label="Percentual recebido" aria-valuenow="${Math.round(percentual)}">
      <span id="rfProgressBar" style="width:${percentual.toFixed(1)}%"></span>
    </div>${acima}`;
  }

  function saidas(linhas) {
    return `<section class="rf-card">
      <div class="rf-title">${icone('arrow-up-right')}Saídas do evento</div>
      ${linhas.map(({nome,valor,estado,detalhe})=>`<div class="rf-saida-row">
        <span>${nome}${valor ? ' · ' + valor : ''}${detalhe || ''}</span>${estado}
      </div>`).join('')}
    </section>`;
  }

  function estorno(recebimento) {
    return `<div class="rf-wrap">
      <div class="rf-head"><strong>${texto(recebimento.nomeEvento)}</strong>
        <span>${texto(recebimento.id)} · ${texto(recebimento.dataFormatada)}</span>
      </div>
      <div class="rf-grid">
        ${indicador('Valor original',moeda(recebimento.valor))}
        ${indicador('Disponível para estorno',moeda(recebimento.saldoDisponivel ?? recebimento.valor))}
      </div>
      <div class="rf-card">
        <div class="rf-title">${icone('rotate-ccw')}Prévia do estorno</div>
        <div class="rf-preview-line">Valor a estornar <strong id="cfEstornoValor"></strong></div>
        <div class="rf-preview-line">Saldo após estorno <strong id="cfEstornoSaldo"></strong></div>
        <small>Registre a devolução depois de transferir o valor ao cliente.</small>
      </div>
    </div>`;
  }

  return {moeda, icone, evento, saidas, estorno};
})();
