window.SaidasMensais = (() => {
  const campos = ['valor', 'comissaoPaga', 'bvPago', 'folhaPago', 'nfPago'];

  function serie(saidas, campo, mes) {
    const chave = campos.includes(campo) ? campo : 'valor';
    const linhas = (saidas || []).filter(x => !mes || Number(x.mes) === Number(mes))
      .map(x => ({mes: Number(x.mes), valor: Number(x[chave] || 0)}));
    const total = linhas.reduce((soma, x) => soma + Math.round(x.valor * 100), 0) / 100;
    return {linhas, total};
  }

  function renderizar(saidas, mes, ordenar, formatar) {
    const filtro = document.getElementById('categoriaSaidaMensal');
    const {linhas, total} = serie(saidas, filtro.value, mes);
    const maximo = Math.max(1, ...linhas.map(x => Math.abs(x.valor)));
    document.getElementById('barsSaidasEvento').innerHTML = ordenar(linhas,'valor').map(x => {
      const largura = Math.abs(x.valor) / maximo * 100;
      return `<div class="bar"><div class="m">${String(x.mes).padStart(2, '0')}</div>
        <div class="track"><div class="fill" style="width:${largura}%"></div></div>
        <div class="v">${formatar(x.valor)}</div></div>`;
    }).join('');
    document.getElementById('totalSaidasEventoMes').textContent = `Total: ${formatar(total)}`;
  }

  return {serie, renderizar};
})();
