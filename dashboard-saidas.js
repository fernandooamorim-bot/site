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
      operacionais, investimentos, pagos, margem:percentual(resultado,entradas),
      fixasPagas:soma(despesas.filter(i => i.despesaFixa ?? i.mensal),'valor'), pendente:soma(abertos,'valor'), recorrente:soma(abertos.filter(i => i.mensal),'valor'), abertos};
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

  function composicao(caixa, recolher = false) {
    const linhas = caixa.linhas.map(linha => {
      const parte = caixa.saidas > 0 ? percentual(linha.valor,caixa.saidas) + ' das saídas' : '';
      const titulo = linha.nome + (linha.qtd ? ' (' + linha.qtd + ')' : '');
      const conteudo = `<span>${titulo}</span><span><b>${moeda(linha.valor)}</b><small>${parte}</small></span>`;
      return linha.itens?.length
        ? `<details><summary class="saida-linha">${conteudo}</summary>${detalhes(linha.itens)}</details>`
        : `<div class="saida-linha">${conteudo}</div>`;
    }).join('');
    const conteudo = `${linhas}<div class="saida-total">${valor('Saídas totais',caixa.saidas)}</div>`;
    return recolher
      ? `<details class="banda-composicao"><summary>Composição das saídas · ${moeda(caixa.saidas)}</summary>${conteudo}</details>`
      : `<section class="banda-bloco"><h3>Composição das saídas</h3>${conteudo}</section>`;
  }

  function valor(nome, numero) {
    return `<div class="saida-linha"><span>${nome}</span><b>${moeda(numero)}</b></div>`;
  }

  function historico(dados) {
    const anos = Object.entries(dados.historico || {}).sort(([a],[b]) => b - a);
    if (!anos.length) return '';
    const totais = anos.map(([,item]) => item.fixas + item.extras + item.investimentos);
    const maximo = Math.max(1,...totais);
    return `<section class="banda-bloco"><h3>Histórico anual da banda</h3>
      <small>Despesas e investimentos pagos em cada ano registrado</small>
      ${anos.map(([ano,item],indice) => `<details>
        <summary class="banda-ano"><span>${texto(ano)}</span>
          <span class="banda-trilho"><i style="width:${100 * totais[indice] / maximo}%"></i></span>
          <b>${moeda(totais[indice])}</b>
        </summary>
        ${valor('Fixas',item.fixas)}${valor('Extraordinárias',item.extras)}${valor('Investimentos',item.investimentos)}
      </details>`).join('')}</section>`;
  }

  function resultadoEventos(realizado, caixa) {
    if (!realizado || !Number.isFinite(realizado.liquido)) return '<p>Resultado dos eventos indisponível para este período.</p>';
    const aposDespesas = (centavos(realizado.liquido) - centavos(caixa.operacionais)) / 100;
    const saldo = (centavos(aposDespesas) - centavos(caixa.investimentos)) / 100;
    return `<small>${realizado.quantidade} evento(s) realizado(s) no período. Os custos da banda seguem a data de pagamento.</small>
      ${valor('Líquido dos eventos realizados',realizado.liquido)}
      ${valor('Despesas operacionais da banda',caixa.operacionais)}
      <div class="saida-total">${valor('Líquido após despesas da banda',aposDespesas)}</div>
      ${valor('Investimentos pagos',caixa.investimentos)}
      ${valor('Saldo após investimentos',saldo)}`;
  }

  function evolucao(dados, mes) {
    const meses = Array.from({length:12}, (_,i) => ({mes:i+1, valor:0}));
    for (const item of dados.itens) {
      if (!item.pagamento?.startsWith(dados.ano + '-')) continue;
      const linha = meses[Number(item.pagamento.slice(5,7))-1];
      if (linha) linha.valor += centavos(item.valor);
    }
    const maximo = Math.max(1,...meses.map(m=>m.valor));
    return `<details class="banda-bloco"><summary>Evolução mensal · ${dados.ano}</summary>
      <small>Despesas e investimentos por mês de pagamento</small>
      ${meses.map(m=>`<div class="banda-ano ${mes===m.mes ? 'banda-selecionado' : ''}">
        <span>${String(m.mes).padStart(2,'0')}</span><span class="banda-trilho"><i style="width:${100*m.valor/maximo}%"></i></span>
        <b>${moeda(m.valor/100)}</b></div>`).join('')}</details>`;
  }

  function apresentar(dados, mes, realizado, gestaoClassica = false) {
    const caixa = recorte(dados,mes);
    const periodo = mes ? String(mes).padStart(2,'0') + '/' + dados.ano : dados.ano;
    const fixas = caixa.fixasPagas;
    const extras = (centavos(caixa.operacionais) - centavos(fixas)) / 100;
    const gastos = soma(caixa.pagos,'valor');
    const compromissos = dados.itens.filter(i => i.mensal && !investimento(i) && i.vencimento.startsWith(String(dados.ano)));
    const fixoMensal = mes ? soma(compromissos.filter(i => Number(i.vencimento.slice(5,7)) === mes),'valor')
      : soma(compromissos,'valor') / 12;
    const custoDireto = (centavos(caixa.entradas) - centavos(caixa.diretos)) / 100;
    const fluxo = `
      <small>Entradas e saídas no período, inclusive de eventos de outros anos.</small>
      ${valor('Recebido líquido de estornos',caixa.entradas)}
      ${valor('Custos dos eventos e ajustes',custoDireto)}
      ${valor('Despesas fixas pagas',fixas)}
      ${valor('Despesas extraordinárias pagas',extras)}
      <div class="saida-total">${valor('Resultado antes dos investimentos',caixa.operacional)}</div>
      ${valor('Investimentos pagos',caixa.investimentos)}
      <div class="saida-total">${valor('Resultado líquido',caixa.resultado)}</div>
      <small>Investimentos sobre recebimentos · ${percentual(caixa.investimentos,caixa.entradas)}</small>
      ${composicao(caixa,gestaoClassica)}
    `;
    return `<div class="saidas-agenda">
      <div class="banda-topo"><div><h3>Gastos da banda · ${periodo}</h3>
        <small>Todos os projetos e tipos de evento · Por data de pagamento</small></div>
        <a href="central-financeira.html?mode=banda">Gerenciar despesas ↗</a></div>
      <section class="banda-destaque"><small>Total pago pela banda fora dos eventos</small>
        <strong>${moeda(gastos)}</strong><small>${caixa.pagos.length} lançamento(s) no período</small></section>
      <div class="banda-grade">
        ${gestaoClassica ? `<div class="banda-caixa">
          <section class="banda-bloco"><h3>Fluxo de caixa</h3>${fluxo}</section>
        </div>` : ''}
        <div>
          <section class="banda-bloco"><h3>Despesas e investimentos</h3>
            ${valor('Despesas fixas pagas',fixas)}
            ${valor('Despesas extraordinárias pagas',extras)}
            ${valor('Investimentos pagos',caixa.investimentos)}
            <details><summary>Pagamentos por categoria</summary>
              ${caixa.pagos.length ? detalhes(caixa.pagos) : '<small>Sem pagamentos no período.</small>'}</details>
          </section>
          ${evolucao(dados,mes)}
          <details class="banda-bloco"><summary>Resultado dos eventos após despesas da banda</summary>
            <div data-resultado-eventos>${resultadoEventos(realizado,caixa)}</div>
          </details>
          ${gestaoClassica ? '' : `<details class="banda-bloco"><summary>Fluxo de caixa · ${moeda(caixa.resultado)}</summary>
            ${fluxo}
          </details>`}
          <section class="banda-bloco"><h3>Compromissos da banda</h3>
            <small>Por vencimento · Valores em aberto entram no caixa ao pagar.</small>
            ${valor(mes ? 'Parcelas recorrentes do mês' : 'Média mensal das parcelas recorrentes',fixoMensal)}
            ${caixa.abertos.length ? `<details><summary>Em aberto da banda · ${moeda(caixa.pendente)}</summary>
              <small>${moeda(caixa.recorrente)} em parcelas recorrentes</small>${detalhes(caixa.abertos)}</details>` : '<small>Sem parcelas em aberto neste período.</small>'}
          </section>
          ${gestaoClassica ? historico(dados) : ''}
        </div>
        ${gestaoClassica ? '' : `<div>${historico(dados)}</div>`}
      </div></div>`;
  }

  // Uma consulta por carga anual, apenas quando o proprietário abre a análise.
  let contexto;
  function resultadoV2(origem, mes) {
    const linhas = origem?.analise?.auditoria;
    if (!Array.isArray(linhas)) return null;
    const realizados = linhas.filter(i => !i.cancelado && !i.futuro && (!mes || Number(i.mes) === mes));
    return {quantidade:realizados.length, liquido:soma(realizados,'caixaLiquidoAtual')};
  }

  function atualizarRealizado(ano, mes, realizado) {
    if (!contexto || String(contexto.ano) !== String(ano) || contexto.mes !== Number(mes)) return;
    contexto.realizado = realizado;
    const destino = contexto.painel.querySelector('[data-resultado-eventos]');
    if (destino && contexto.dados) destino.innerHTML = resultadoEventos(realizado,recorte(contexto.dados,contexto.mes));
  }

  function configurar(origem, ano, mes) {
    const painel = document.getElementById('visaoBanda');
    const aba = document.querySelector('[data-dashboard-tab="banda"]');
    const secao = document.getElementById('gestaoBanda');
    if (!contexto) {
      if (aba) {
        aba.hidden = false;
        aba.addEventListener('click', atualizar);
      } else {
        secao.addEventListener('toggle', atualizar);
      }
    }
    if (contexto?.origem !== origem || contexto.ano !== ano) {
      contexto = {origem, ano, painel, secao};
      painel.replaceChildren();
    }
    contexto.mes = Number(mes) || 0;
    contexto.realizado = resultadoV2(origem,contexto.mes);
    atualizar();
  }

  async function atualizar() {
    const atual = contexto;
    const {painel, secao} = atual;
    if (painel.hidden || (secao && !secao.open)) return;
    if (!atual.consulta) {
      painel.textContent = 'Consultando movimentações da banda…';
      atual.consulta = carregar(atual.ano);
    }
    const dados = await atual.consulta.catch(() => null);
    if (atual !== contexto) return;
    if (!dados) {
      atual.consulta = null;
      painel.innerHTML = '<p>Não foi possível consultar as despesas.</p><button type="button">Tentar novamente</button>';
      painel.querySelector('button').onclick = atualizar;
      return;
    }
    atual.dados = dados;
    painel.innerHTML = apresentar(dados,atual.mes,atual.realizado,Boolean(secao));
  }

  return {carregar, recorte, composicao, configurar, atualizarRealizado, resultadoV2, apresentar};
})();
