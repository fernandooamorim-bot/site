window.EventoFinanceiro = (() => {
  function pendencia(valor) {
    const campo = document.getElementById('valorBV');
    const parceiro = document.getElementById('idBV');
    if (campo.disabled || parceiro.disabled) return null;
    if (campo.value.trim() && valor === null) return { id:'valorBV', mensagem:'Informe um valor de BV válido.' };
    if (valor > 0 && !parceiro.value) return { id:'idBV', mensagem:'Selecione o parceiro para este BV.' };
    return null;
  }

  function atualizar() {
    const campo = document.getElementById('valorBV');
    const parceiro = document.getElementById('idBV');
    const obrigatorio = !parceiro.disabled && Number(campo.value.replace(/[^0-9]/g, '')) > 0;
    parceiro.setAttribute('aria-required', String(obrigatorio));
    document.getElementById('regraBV').hidden = !obrigatorio;
    if (!obrigatorio || parceiro.value) window.EdicaoValidacao?.resolver('idBV');
  }

  function atualizarNF(percentual) {
    const taxa = Number(String(percentual).replace(',', '.'));
    document.getElementById('labelNF').textContent = taxa > 0
      ? 'Emitir Nota Fiscal (' + taxa.toLocaleString('pt-BR') + '% do valor total)'
      : 'Emitir Nota Fiscal';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const valor = document.getElementById('valorBV');
    valor.addEventListener('input', atualizar);
    valor.addEventListener('change', atualizar);
    document.getElementById('idBV').addEventListener('change', atualizar);
    atualizar();
  });
  function resumoImpacto(impacto) {
    const moeda = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
    const taxa = Number(impacto.percentualNF);
    const linhas = [
      [taxa > 0 ? 'NF (' + taxa.toLocaleString('pt-BR') + '%)' : 'NF', impacto.nfAnterior, impacto.nfNova],
      ['Base da comissão', impacto.baseAnterior, impacto.baseNova],
      ['Comissão', impacto.comissaoAnterior, impacto.comissaoNova]
    ];
    return `<table class="impacto-edicao">
      <thead><tr><th scope="col">Valores</th><th scope="col">Antes</th><th scope="col">Depois</th></tr></thead>
      <tbody>${linhas.map(([titulo, anterior, novo]) => `<tr>
        <th scope="row">${titulo}</th><td>${moeda.format(anterior)}</td><td>${moeda.format(novo)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  }

  return { pendencia, atualizar, atualizarNF, resumoImpacto };
})();
