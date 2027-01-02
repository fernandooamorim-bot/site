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

  const arquivo = 'fileComprovanteBanda';
  const destinoLink = 'comprovanteBanda';

  function camposPagamento() {
    return `<label>Data do pagamento<input type="date" name="data" value="${hoje()}" max="${hoje()}" required></label>
      <div class="db-comprovante">${montarCampoComprovante_(arquivo,destinoLink)}</div>`;
  }

  function prepararPagamento(campos, referencia) {
    const input = campos[arquivo];
    const link = campos[destinoLink];
    const aviso = input.form.querySelector('[role=alert]');
    const botao = input.form.querySelector('[type=submit]');
    const enviar = async () => {
      botao.disabled = true;
      if (campos.inicio) campos.inicio.readOnly = true;
      try {
        await iniciarUploadComprovante_(arquivo, destinoLink);
      } finally {
        botao.disabled = false;
        if (campos.inicio) campos.inicio.readOnly = false;
      }
    };
    input.onchange = enviar;
    campos[arquivo + 'Tentar'].onclick = enviar;
    const atualizar = () => {
      const chave = referencia();
      if (input.dataset.referencia && input.dataset.referencia !== chave && (link.value || input.files.length)) {
        removerComprovanteSelecionado_(arquivo);
        link.value = '';
        aviso.textContent = 'O mês mudou. Anexe o comprovante novamente.';
      }
      input.dataset.referencia = chave;
    };
    atualizar();
    return atualizar;
  }

  function formulario(titulo, campos, acao, enviar) {
    const dialog = document.createElement('dialog');
    dialog.className = 'db-area db-dialog';
    dialog.innerHTML = `<form><h3 class="cf-titulo"><i data-lucide="wallet" aria-hidden="true"></i>${titulo}</h3>${campos}<p role="alert"></p>
      <div class="db-topo"><button type="button">Voltar</button><button class="db-primario" type="submit">${acao}</button></div></form>`;
    document.body.append(dialog);
    const formulario = dialog.querySelector('form');
    const voltar = formulario.querySelector('.db-topo button');
    const ocupado = () => voltar.disabled || uploadComprovanteAtivo_;
    voltar.onclick = () => { if (!ocupado()) dialog.close(); };
    dialog.onclose = () => {
      if (formulario.elements[arquivo]) removerComprovanteSelecionado_(arquivo);
      dialog.remove();
    };
    dialog.oncancel = event => { if (ocupado()) event.preventDefault(); };
    formulario.onsubmit = async event => {
      event.preventDefault();
      if (ocupado()) return;
      const valores = Object.fromEntries(new FormData(formulario));
      const comprovante = formulario.elements[arquivo];
      if (comprovante && !comprovante.matches(':disabled')) {
        if (!confirmarSemComprovante_(arquivo,destinoLink)) return;
        valores.link = formulario.elements[destinoLink].value.trim();
      }
      const aviso = dialog.querySelector('[role=alert]');
      aviso.textContent = 'Salvando…';
      const ativos = Array.from(formulario.elements).filter(b => !b.disabled);
      for (const b of ativos) b.disabled = true;
      try {
        await enviar(valores);
        dialog.close();
      } catch (err) {
        aviso.textContent = err.message;
        for (const b of ativos) b.disabled = false;
      }
    };
    dialog.showModal();
    window.lucide?.createIcons();
    return formulario.elements;
  }

  let consultaVencidas = 0;
  async function atualizarVencidas() {
    const pedido = ++consultaVencidas;
    const alerta = document.getElementById('badgeVencidasBanda');
    try {
      const dados = await Auth.apiCall('consultarDespesasBanda', {vencidas:'1'});
      if (!dados?.sucesso || !Array.isArray(dados.itens)) throw new Error('Falha ao consultar despesas vencidas.');
      if (pedido === consultaVencidas) {
        const quantidade = dados.itens.length;
        alerta.hidden = quantidade === 0;
        alerta.textContent = String(quantidade);
        alerta.setAttribute('aria-label', quantidade === 1 ? '1 despesa vencida' : quantidade + ' despesas vencidas');
      }
      return dados;
    } catch (err) {
      if (pedido === consultaVencidas) {
        alerta.hidden = false;
        alerta.textContent = '!';
        alerta.setAttribute('aria-label', 'Falha ao consultar despesas vencidas');
      }
      return null;
    }
  }

  function abrir(form,resumo) {
    form.innerHTML = `<div class="db-area">
      <div class="db-topo"><h3 class="cf-titulo"><i data-lucide="wallet" aria-hidden="true"></i>Despesas da Banda</h3><button class="db-primario" disabled><i data-lucide="plus" aria-hidden="true"></i>Nova despesa</button></div>
      <div class="db-filtros"><label>Vencimento<input type="month" min="1900-01" max="2099-12" value="${hoje().slice(0,7)}"></label>
      <label>Situação<select><option value="abertas" selected>Em aberto</option><option value="todas">Todas</option>
      <option value="pagas">Pagas</option><option value="vencidas">Vencidas neste mês</option><option value="atrasos">Vencidas · todos os meses</option></select></label></div>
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
      if (operacao === 'criar' || operacao === 'criarPaga') {
        mes.value = campos.inicio.slice(0,7);
        situacao.value = operacao === 'criarPaga' ? 'pagas' : 'abertas';
      }
      if (situacao.value !== 'atrasos') atualizarVencidas();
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
        <label class="db-situacao">Situação<select name="situacao"><option value="aberta">Em aberto</option><option value="paga">Já paguei</option></select></label>
        <fieldset class="db-pagamento" hidden disabled>${camposPagamento()}</fieldset>
        <p class="db-orientacao">A despesa fica em aberto até a confirmação do pagamento.</p>`, 'Cadastrar', valores => {
          const entrada = valores.valor.trim();
          const valor = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(entrada)
            ? entrada.replaceAll('.','').replace(',','.') : entrada.replace(',','.');
          if (!/^\d{1,9}(\.\d{1,2})?$/.test(valor) || !(Number(valor)>0)) throw new Error('Confira o valor em reais.');
          const paga = valores.situacao === 'paga';
          delete valores.situacao;
          return salvar(paga ? 'criarPaga' : 'criar',{...valores,valor,operationKey});
        });
      const formCadastro = campos.inicio.form;
      const pagamento = formCadastro.querySelector('.db-pagamento');
      const situacaoCadastro = formCadastro.querySelector('.db-situacao');
      const atualizarReferencia = prepararPagamento(campos, () => campos.inicio.value
        ? operationKey + ':' + campos.inicio.value.slice(0,7) : '');
      campos.inicio.onchange = atualizarReferencia;
      const atualizarSituacao = () => {
        const mensal = campos.mensal.value === '1';
        if (mensal) campos.situacao.value = 'aberta';
        const paga = campos.situacao.value === 'paga';
        situacaoCadastro.hidden = campos.situacao.disabled = mensal;
        pagamento.hidden = pagamento.disabled = !paga;
        formCadastro.querySelector('.db-orientacao').textContent = paga
          ? 'O pagamento será registrado na data informada.' : 'A despesa fica em aberto até a confirmação do pagamento.';
        formCadastro.querySelector('[type=submit]').textContent = paga ? 'Cadastrar e dar baixa' : 'Cadastrar';
      };
      campos.mensal.onchange = campos.situacao.onchange = atualizarSituacao;
      atualizarSituacao();
      for (const nome of resposta.categorias) campos.categoria.add(opcao(nome,nome === 'Equipamentos' ? 'Equipamentos · Investimento' : nome));
      campos.vendedor.onchange = () => {
        campos.beneficiario.readOnly = !!campos.vendedor.value;
        campos.beneficiario.value = campos.vendedor.value ? campos.vendedor.selectedOptions[0].text : '';
      };
      const vendedores = await preaquecerVendedores_();
      if (campos.vendedor) for (const v of vendedores) campos.vendedor.add(opcao(v.id,v.nome));
    };
    function exibir() {
      const atrasos = situacao.value === 'atrasos';
      const todos = resposta.itens.filter(i => atrasos || i.vencimento.startsWith(mes.value)).sort((a,b) => a.vencimento.localeCompare(b.vencimento));
      const pagos = todos.filter(i => i.pagamento);
      const abertos = todos.filter(i => !i.pagamento);
      const vencidos = abertos.filter(i => i.vencimento < resposta.hoje);
      resumo.innerHTML = atrasos
        ? `<div class="db-area"><h4>Vencidas · todos os meses</h4>
          ${indicadores([['Total vencido',total(vencidos)]])}</div>`
        : `<div class="db-area"><h4 class="cf-titulo"><i data-lucide="calendar-days" aria-hidden="true"></i>Vencimentos de ${data(mes.value)}</h4>
        ${indicadores([['Total previsto',total(todos)],['Pago',total(pagos)],['Em aberto',total(abertos)],['Vencido',total(vencidos)]])}
        ${categorias(pagos)}</div>`;
      window.lucide?.createIcons();
      const itens = {todas:todos, abertas:abertos, pagas:pagos, vencidas:vencidos, atrasos:vencidos}[situacao.value];
      lista.textContent = itens.length ? '' : situacao.value === 'abertas'
        ? 'Nenhuma parcela em aberto neste mês. Use Pagas ou Todas para ver os lançamentos registrados.'
        : 'Nenhuma despesa para este filtro.';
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
          acoes.firstChild.onclick = () => {
            const campos = formulario('Registrar pagamento',`
            <p>${texto(i.descricao)} · ${texto(i.beneficiario)} · ${moeda(i.valor)}</p>
            ${i.vendedor ? '<p>Se vai pagar junto com a comissão, selecione esta parcela no fechamento.</p>' : ''}
            ${camposPagamento()}`,
            'Confirmar pagamento', valores => salvar('pagar',{chave:i.chave,...valores}));
            prepararPagamento(campos, () => i.chave);
          };
          acoes.lastChild.onclick = () => formulario('Confirmar cancelamento',
            `<p>Cancelar ${texto(i.descricao)} com vencimento em ${data(i.vencimento)}${i.mensal?' e todas as parcelas seguintes':''}?</p>`,
            'Confirmar', () => salvar('encerrar',{chave:i.chave}));
          linha.append(acoes);
        }
        lista.append(linha);
      }
    }
    async function carregar(entrada = false) {
      const atual = ++versao;
      nova.disabled = true;
      resposta = null;
      resumo.textContent = '';
      lista.textContent = 'Consultando despesas…';
      try {
        let dados;
        if (entrada || situacao.value === 'atrasos') {
          dados = await atualizarVencidas();
          if (atual !== versao || !area.isConnected) return;
          if (!dados) throw new Error('Falha ao consultar despesas vencidas.');
          if (entrada && dados.itens.length) situacao.value = 'atrasos';
        }
        const atrasos = situacao.value === 'atrasos';
        mes.closest('label').hidden = atrasos;
        if (!atrasos) {
          if (!mes.value) { lista.textContent = 'Selecione o mês.'; return; }
          dados = await consultar(mes.value.slice(0,4));
        }
        if (atual !== versao || !area.isConnected) return;
        resposta = dados;
        nova.disabled = false;
        exibir();
      } catch (err) {
        if (atual !== versao || !area.isConnected) return;
        lista.textContent = err.message;
        const repetir = document.createElement('button');
        repetir.textContent = 'Tentar novamente';
        repetir.onclick = () => carregar(entrada);
        lista.append(repetir);
      }
    }
    mes.onchange = () => carregar();
    situacao.onchange = () => {
      if (!resposta || mes.closest('label').hidden || situacao.value === 'atrasos') carregar();
      else exibir();
    };
    carregar(true);
  }

  let consultaVendedor = 0;
  async function comissao(vendedor) {
    const pedido = ++consultaVendedor;
    const box = document.getElementById('vinculoBanda');
    if (!box) return;
    box.replaceChildren();
    recalcularTotaisAjustesDetalhadosComissao_();
    if (!vendedor || !ehProprietario_()) return;
    try {
      const resp = await Auth.apiCall('consultarDespesasBanda', {idVendedor: vendedor.id});
      if (pedido !== consultaVendedor || !box.isConnected) return;
      if (!resp?.sucesso || !Array.isArray(resp.parcelas)) throw new Error('Consulta indisponível');
      if (resp.parcelas.length) mostrarParcelasPendentes(box, resp.parcelas);
    } catch (err) {
      if (pedido !== consultaVendedor || !box.isConnected) return;
      const tentar = document.createElement('button');
      tentar.type = 'button';
      tentar.className = 'btn secondary';
      tentar.textContent = 'Falha ao consultar parcelas. Tentar novamente';
      tentar.onclick = () => comissao(vendedor);
      box.append(tentar);
    }
  }

  function mostrarParcelasPendentes(box, parcelas) {
    const meses = [...new Set(parcelas.map(i => i.vencimento.slice(0,7)))];
    const painel = document.createElement('details');
    painel.innerHTML = `
      <summary>Incluir parcela pendente <span></span></summary>
      <label for="mesParcelaBanda">Mês de vencimento</label>
      <select id="mesParcelaBanda"></select>
      <label for="parcelaBanda">Parcela a pagar neste fechamento</label>
      <select id="parcelaBanda"></select>
      <p class="commission-section-copy">Ao selecionar uma parcela, retire o crédito manual referente à mesma despesa.</p>`;
    const mes = painel.querySelector('#mesParcelaBanda');
    const parcela = painel.querySelector('#parcelaBanda');
    for (const chave of meses) {
      const [ano, numero] = chave.split('-');
      mes.add(opcao(chave, numero + '/' + ano));
    }
    const atualizar = () => {
      parcela.replaceChildren(opcao('', 'Sem parcela neste fechamento'));
      for (const item of parcelas.filter(i => i.vencimento.startsWith(mes.value))) {
        const option = opcao(item.chave, data(item.vencimento) + ' · ' + item.descricao + ' · ' + moeda(item.valor));
        option.dataset.valor = item.valor;
        parcela.add(option);
      }
      recalcularTotaisAjustesDetalhadosComissao_();
    };
    const indicar = () => {
      painel.querySelector('summary span').textContent = parcela.value
        ? moeda(valorSelecionado()) + ' incluídos'
        : parcelas.length + ' em aberto · ' + mes.options[0].text;
    };
    mes.onchange = () => { atualizar(); indicar(); };
    parcela.onchange = () => { recalcularTotaisAjustesDetalhadosComissao_(); indicar(); };
    box.append(painel);
    atualizar();
    indicar();
  }

  function valorSelecionado() {
    return Number(document.getElementById('parcelaBanda')?.selectedOptions[0]?.dataset.valor || 0);
  }
  return { abrir, comissao, valorSelecionado, atualizarVencidas };
})();
