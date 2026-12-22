window.DespesasBanda = (() => {
  const dinheiro = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
  const moeda = valor => dinheiro.format(valor);
  const total = itens => itens.reduce((s,i) => s + Math.round(i.valor * 100),0) / 100;
  const data = iso => iso.split('-').reverse().join('/');
  const texto = valor => String(valor).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const hoje = () => new Date().toLocaleDateString('sv-SE',{timeZone:'America/Fortaleza'});
  const opcao = (id,nome) => new Option(nome,id);

  async function consultar(ano) {
    const resp = await Auth.apiCall('consultarDespesasBanda',{ano});
    if (!resp?.sucesso) throw new Error(resp?.mensagem || 'Falha ao consultar despesas.');
    return resp;
  }

  function indicadores(pares) {
    return '<div class="db-numeros">' + pares.map(([nome,valor]) =>
      `<div><small>${nome}</small><strong>${moeda(valor)}</strong></div>`).join('') + '</div>';
  }

  function categorias(pagos) {
    const grupos = new Map();
    for (const item of pagos) {
      if (!grupos.has(item.categoria)) grupos.set(item.categoria,[]);
      grupos.get(item.categoria).push(item);
    }
    return [...grupos].sort((a,b) => total(b[1])-total(a[1])).map(([nome,itens]) =>
      `<details><summary>${texto(nome)} · ${moeda(total(itens))}</summary>${itens.map(i =>
        `<p>${data(i.pagamento)} · ${texto(i.beneficiario)} · ${texto(i.descricao)} · ${moeda(i.valor)}</p>`).join('')}</details>`).join('');
  }

  let sequencia = 0;
  async function painel(ano,mes) {
    const box = document.getElementById('painelBanda');
    if (!box || !ano) return;
    const pedido = ++sequencia;
    box.hidden = false;
    box.className = 'db-area db-painel';
    box.textContent = 'Consultando caixa da banda…';
    try {
      const {itens,fluxo} = await consultar(ano);
      if (pedido !== sequencia) return;
      const periodo = Number(mes) > 0 ? ano + '-' + String(mes).padStart(2,'0') : String(ano);
      const pagos = itens.filter(i => i.pagamento?.startsWith(periodo));
      const pendentes = itens.filter(i => !i.pagamento && i.vencimento.startsWith(periodo));
      const caixa = Object.values(fluxo).filter(f => !Number(mes) || f.mes === Number(mes)).reduce((s,f) => s + f.caixaLiquido,0);
      box.innerHTML = `<div class="db-topo"><h3>Caixa da banda</h3><a href="central-financeira.html?mode=banda">Ver despesas ↗</a></div>
        <p>Todos os projetos · ${data(periodo)} · Pagamentos pela data de movimentação</p>
        ${indicadores([['Despesas pagas',total(pagos)],['Em aberto por vencimento',total(pendentes)],['Fluxo líquido com despesas',caixa]])}
        ${categorias(pagos)}`;
    } catch (err) {
      if (pedido === sequencia) box.textContent = 'Caixa da banda indisponível. ' + err.message;
    }
  }

  function formulario(titulo, campos, acao, enviar) {
    const dialog = document.createElement('dialog');
    dialog.className = 'db-area db-dialog';
    dialog.innerHTML = `<form><h3>${titulo}</h3>${campos}<p role="alert"></p>
      <div class="db-topo"><button type="button">Voltar</button><button class="db-primario" type="submit">${acao}</button></div></form>`;
    document.body.append(dialog);
    const formulario = dialog.querySelector('form');
    const voltar = dialog.querySelector('button');
    voltar.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.oncancel = event => { if (voltar.disabled) event.preventDefault(); };
    formulario.onsubmit = async event => {
      event.preventDefault();
      if (voltar.disabled) return;
      const valores = Object.fromEntries(new FormData(formulario));
      const aviso = dialog.querySelector('[role=alert]');
      aviso.textContent = 'Salvando…';
      for (const b of formulario.elements) b.disabled = true;
      try {
        await enviar(valores);
        dialog.close();
      } catch (err) {
        aviso.textContent = err.message;
        for (const b of formulario.elements) b.disabled = false;
      }
    };
    dialog.showModal();
    return formulario.elements;
  }

  function abrir(form,resumo) {
    form.innerHTML = `<div class="db-area">
      <div class="db-topo"><h3>Despesas da Banda</h3><button class="db-primario" disabled>+ Nova despesa</button></div>
      <div class="db-filtros"><label>Vencimento<input type="month" min="1900-01" max="2099-12" value="${hoje().slice(0,7)}"></label>
      <label>Situação<select><option>Todas</option><option>Em aberto</option><option>Pagas</option><option>Vencidas</option></select></label></div>
      <div class="db-lista" aria-live="polite"></div></div>`;
    const area = form.firstElementChild;
    const nova = area.querySelector('button');
    const mes = area.querySelector('input');
    const situacao = area.querySelector('select');
    const lista = area.querySelector('.db-lista');
    let resposta;
    let versao = 0;
    async function salvar(operacao,campos) {
      const resultado = await Auth.apiCall('alterarDespesaBanda',{operacao,...campos});
      if (!resultado?.sucesso) throw new Error(resultado?.mensagem || 'Falha ao salvar.');
      if (campos.inicio) mes.value = campos.inicio.slice(0,7);
      situacao.selectedIndex = 0;
      carregar();
    }
    nova.onclick = async () => {
      const operationKey = crypto.randomUUID();
      const campos = formulario('Nova despesa',`
        <label>Descrição<input name="descricao" maxlength="120" required placeholder="Ex. Troca de pele da bateria"></label>
        <label>Categoria<select name="categoria" required><option value="">Escolha uma categoria</option></select></label>
        <label>Vincular a vendedor<select name="vendedor"><option value="">Sem vínculo com comissão</option></select></label>
        <label>Beneficiário ou fornecedor<input name="beneficiario" maxlength="120" required></label>
        <div class="db-filtros"><label>Valor (R$)<input name="valor" inputmode="decimal" placeholder="0,00" required></label>
        <label>Frequência<select name="mensal"><option value="0">Avulsa</option><option value="1">Mensal</option></select></label></div>
        <label>Primeiro vencimento<input name="inicio" type="date" value="${mes.value === hoje().slice(0,7) ? hoje() : mes.value+'-01'}" required></label>
        <p>A despesa fica em aberto até a confirmação do pagamento.</p>`, 'Cadastrar', valores => {
          const entrada = valores.valor.trim();
          const valor = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(entrada)
            ? entrada.replaceAll('.','').replace(',','.') : entrada.replace(',','.');
          if (!/^\d{1,9}(\.\d{1,2})?$/.test(valor) || !(Number(valor)>0)) throw new Error('Confira o valor em reais.');
          return salvar('criar',{...valores,valor,operationKey});
        });
      for (const nome of resposta.categorias) campos.categoria.add(opcao(nome,nome));
      campos.vendedor.onchange = () => {
        campos.beneficiario.readOnly = !!campos.vendedor.value;
        campos.beneficiario.value = campos.vendedor.value ? campos.vendedor.selectedOptions[0].text : '';
      };
      const vendedores = await preaquecerVendedores_();
      if (campos.vendedor) for (const v of vendedores) campos.vendedor.add(opcao(v.id,v.nome));
    };
    function exibir() {
      const todos = resposta.itens.filter(i => i.vencimento.startsWith(mes.value)).sort((a,b) => a.vencimento.localeCompare(b.vencimento));
      const pagos = todos.filter(i => i.pagamento);
      const abertos = todos.filter(i => !i.pagamento);
      const vencidos = abertos.filter(i => i.vencimento < resposta.hoje);
      resumo.innerHTML = `<div class="db-area"><h4>Vencimentos de ${data(mes.value)}</h4>
        ${indicadores([['Total previsto',total(todos)],['Pago',total(pagos)],['Em aberto',total(abertos)],['Vencido',total(vencidos)]])}
        ${categorias(pagos)}</div>`;
      const itens = [todos,abertos,pagos,vencidos][situacao.selectedIndex];
      lista.textContent = itens.length ? '' : 'Nenhuma despesa para este filtro.';
      for (const i of itens) {
        const linha = document.createElement('article');
        const status = i.pagamento ? 'Pago em '+data(i.pagamento) : (i.vencimento < resposta.hoje ? 'Vencida' : 'Em aberto');
        linha.innerHTML = `<div class="db-topo"><strong>${texto(i.descricao)}</strong><b>${moeda(i.valor)}</b></div>
          <p>${texto(i.beneficiario)} · ${texto(i.categoria)} · ${i.mensal?'Mensal':'Avulsa'}</p>
          <small>Vence em ${data(i.vencimento)} · ${status}${i.fechamento?' · Com comissão':''}</small>`;
        if (i.pagamento && /^https:\/\//i.test(i.link)) {
          const link = document.createElement('a');
          link.href = i.link;
          link.textContent = 'Comprovante ↗';
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          linha.append(link);
        } else if (!i.pagamento) {
          const acoes = document.createElement('div');
          acoes.className = 'db-acoes';
          acoes.innerHTML = `<button>Registrar pagamento</button><button>${i.mensal?'Encerrar a partir daqui':'Cancelar despesa'}</button>`;
          acoes.firstChild.onclick = () => formulario('Registrar pagamento',`
            <p>${texto(i.descricao)} · ${texto(i.beneficiario)} · ${moeda(i.valor)}</p>
            ${i.vendedor ? '<p>Se vai pagar junto com a comissão, selecione esta parcela no fechamento.</p>' : ''}
            <label>Data do pagamento<input type="date" name="data" value="${hoje()}" max="${hoje()}" required></label>
            <label>Link do comprovante (opcional)<input type="url" name="link" placeholder="https://"></label>`,
            'Confirmar pagamento', valores => salvar('pagar',{chave:i.chave,...valores}));
          acoes.lastChild.onclick = () => formulario('Confirmar cancelamento',
            `<p>Cancelar ${texto(i.descricao)} com vencimento em ${data(i.vencimento)}${i.mensal?' e todas as parcelas seguintes':''}?</p>`,
            'Confirmar', () => salvar('encerrar',{chave:i.chave}));
          linha.append(acoes);
        }
        lista.append(linha);
      }
    }
    async function carregar() {
      const atual = ++versao;
      nova.disabled = situacao.disabled = true;
      resumo.textContent = '';
      lista.textContent = 'Consultando despesas…';
      if (!mes.value) { lista.textContent = 'Selecione o mês.'; return; }
      try {
        const dados = await consultar(mes.value.slice(0,4));
        if (atual !== versao || !area.isConnected) return;
        resposta = dados;
        nova.disabled = situacao.disabled = false;
        exibir();
      } catch (err) {
        if (atual !== versao) return;
        lista.textContent = err.message;
        const repetir = document.createElement('button');
        repetir.textContent = 'Tentar novamente';
        repetir.onclick = carregar;
        lista.append(repetir);
      }
    }
    mes.onchange = carregar;
    situacao.onchange = exibir;
    carregar();
  }

  let consultaVendedor = 0;
  async function comissao(vendedor) {
    const pedido = ++consultaVendedor;
    const box = document.getElementById('vinculoBanda');
    if (!box) return;
    box.replaceChildren();
    recalcularTotaisAjustesDetalhadosComissao_();
    if (!vendedor || !ehProprietario_()) return;
    box.innerHTML = '<label>Incluir despesa da banda no pagamento<input type="month"></label><div></div>';
    const mes = box.querySelector('input');
    mes.value = hoje().slice(0,7);
    const destino = box.lastElementChild;
    mes.onchange = async () => {
      const alvo = mes.value;
      destino.textContent = 'Conferindo parcelas…';
      recalcularTotaisAjustesDetalhadosComissao_();
      try {
        const {itens} = await consultar(alvo.slice(0,4));
        if (pedido !== consultaVendedor || alvo !== mes.value || !box.isConnected) return;
        const parcelas = itens.filter(i => i.vendedor === String(vendedor.id) && i.vencimento.startsWith(alvo));
        const select = document.createElement('select');
        select.id = 'parcelaBanda';
        select.setAttribute('aria-label','Despesa vinculada');
        select.add(opcao('','Somente comissão e ajustes manuais'));
        for (const i of parcelas) {
          const option = opcao(i.chave,i.descricao+' · '+moeda(i.valor)+(i.pagamento?' · Já paga':''));
          option.dataset.valor = i.valor;
          option.disabled = !!i.pagamento;
          select.add(option);
        }
        select.onchange = recalcularTotaisAjustesDetalhadosComissao_;
        destino.replaceChildren(select);
      } catch (err) {
        if (pedido === consultaVendedor && alvo === mes.value) destino.textContent = err.message;
      }
    };
    mes.onchange();
  }
  function valorSelecionado() {
    return Number(document.getElementById('parcelaBanda')?.selectedOptions[0]?.dataset.valor || 0);
  }
  return { abrir, painel, comissao, valorSelecionado };
})();
