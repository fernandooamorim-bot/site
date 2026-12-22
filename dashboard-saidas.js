// Recorte de caixa por movimentação. Os indicadores de contrato continuam por evento.
window.SaidasAgenda = (() => {
  const brl = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
  const moeda = valor => brl.format(valor);
  const centavos = valor => Math.round(Number(valor || 0) * 100);
  const soma = (lista, campo) => lista.reduce((s, item) => s + centavos(item[campo]), 0) / 100;
  const texto = valor => String(valor || '').replace(/[&"<>]/g, c => ({'&':'&amp;', '"':'&quot;', '<':'&lt;', '>':'&gt;'}[c]));
  const data = iso => iso.split('-').reverse().join('/');
  const investimento = item => item.categoria === 'Equipamentos';
  const percentual = (valor, base) => base > 0 ? (100 * valor / base).toFixed(2).replace('.', ',') + '%' : '—';

  async function carregar(ano) {
    try {
      const dados = await Auth.apiCall('consultarDespesasBanda', {ano, dashboard:1});
      if (dados?.sucesso && dados.fluxo && Array.isArray(dados.itens)) return {...dados, ano};
    } catch (erro) {
      if (erro.name === 'AuthSessionError') throw erro;
    }
    return null;
  }

  function recorte(dados, mes) {
    if (!dados) return null;
    const periodo = mes ? dados.ano + '-' + String(mes).padStart(2,'0') : String(dados.ano);
    const fluxo = Object.values(dados.fluxo).filter(m => !mes || m.mes === Number(mes));
    const pagos = dados.itens.filter(i => i.pagamento?.startsWith(periodo));
    const abertos = dados.itens.filter(i => !i.pagamento && i.vencimento.startsWith(periodo));
    const despesas = pagos.filter(i => !investimento(i));
    const compras = pagos.filter(investimento);
    const entradas = soma(fluxo,'entradasLiquidas');
    const saidas = soma(fluxo,'saidas');
    const resultado = (centavos(entradas) - centavos(saidas)) / 100;
    const operacionais = soma(despesas,'valor');
    const investimentos = soma(compras,'valor');
    // O livro já inclui as duas classes da banda em outrasSaidas.
    const outras = (centavos(soma(fluxo,'outrasSaidas')) - centavos(operacionais) - centavos(investimentos)) / 100;
    const linhas = [['Folha de custo paga','folha'], ['Comissões pagas','comissao'], ['BV pago','bv'], ['NF paga','nf']]
      .map(([nome,campo]) => ({nome, valor:soma(fluxo,campo), qtd:soma(fluxo,campo+'Qtd')}));
    if (outras) linhas.push({nome:'Outras saídas e ajustes', valor:outras});
    linhas.push({nome:'Despesas operacionais da banda',valor:operacionais,itens:despesas,qtd:despesas.length},
      {nome:'Investimentos em equipamentos',valor:investimentos,itens:compras,qtd:compras.length});
    const operacional = (centavos(resultado) + centavos(investimentos)) / 100;
    const diretos = (centavos(operacional) + centavos(operacionais)) / 100;
    return {fluxo, linhas, entradas, saidas, resultado, operacional, diretos,
      operacionais, investimentos, margem:percentual(resultado,entradas),
      mensalPago:soma(despesas.filter(i => i.mensal),'valor'), pendente:soma(abertos,'valor'), recorrente:soma(abertos.filter(i => i.mensal),'valor'), abertos};
  }

  function detalhes(itens) {
    const grupos = new Map();
    for (const item of itens) {
      if (!grupos.has(item.categoria)) grupos.set(item.categoria, []);
      grupos.get(item.categoria).push(item);
    }
    return [...grupos].map(([categoria,lista]) => {
      const registros = lista.map(i => {
        const comprovante = /^https:\/\//i.test(i.link) ? `<a href="${texto(i.link)}" target="_blank" rel="noopener noreferrer">Comprovante ↗</a>` : '';
        return `<div class="saida-item"><span>${data(i.pagamento || i.vencimento)} · ${texto(i.beneficiario)}
          <small>${texto(i.descricao)}${i.mensal ? ' · Mensal' : ''} ${comprovante}</small></span><b>${moeda(i.valor)}</b></div>`;
      }).join('');
      return `<details class="saida-grupo"><summary>${texto(categoria)} · ${moeda(soma(lista,'valor'))}</summary>${registros}</details>`;
    }).join('');
  }

  function composicao(caixa) {
    const linhas = caixa.linhas.map(linha => {
      const parte = caixa.saidas > 0 ? percentual(linha.valor,caixa.saidas) + ' das saídas' : '';
      const titulo = `${linha.nome}${linha.qtd ? ' (' + linha.qtd + ')' : ''}`;
      const conteudo = `<span>${titulo}</span><span><b>${moeda(linha.valor)}</b><small>${parte}</small></span>`;
      return linha.itens?.length
        ? `<details><summary class="saida-linha">${conteudo}</summary>${detalhes(linha.itens)}</details>`
        : `<div class="saida-linha">${conteudo}</div>`;
    }).join('');
    const valor = (nome, numero) => `<div class="saida-linha"><span>${nome}</span><b>${moeda(numero)}</b></div>`;
    return `<div class="saidas-agenda">${linhas}
      <div class="saida-total">${valor('Saídas totais',caixa.saidas)}</div>
      ${valor('Recebido líquido de estornos',caixa.entradas)}
      ${valor('Após custos diretos e ajustes',caixa.diretos)}
      ${valor('Resultado antes dos investimentos',caixa.operacional)}
      <div class="saida-total">${valor('Resultado líquido',caixa.resultado)}</div>
      <div class="saida-linha"><span>Margem sobre o recebido</span><b>${caixa.margem}</b></div>
      ${caixa.mensalPago ? valor('Recorrentes já incluídas nas despesas',caixa.mensalPago) : ''}
      ${pendencias(caixa)}
      <a href="central-financeira.html?mode=banda">Gerenciar despesas da banda ↗</a></div>`;
  }

  function pendencias(caixa) {
    if (!caixa.abertos.length) return '';
    return `<details class="saida-pendente"><summary>Em aberto da banda · ${moeda(caixa.pendente)}</summary>
      <small>Por vencimento · ${moeda(caixa.recorrente)} em parcelas recorrentes. O caixa muda ao confirmar o pagamento.</small>
      ${detalhes(caixa.abertos)}</details>`;
  }

  return {carregar, recorte, composicao, pendencias};
})();
