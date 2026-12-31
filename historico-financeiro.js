window.HistoricoFinanceiro = (() => {
  const brl = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
  const moeda = valor => brl.format(valor);
  const reais = itens => itens.reduce((s, item) => s + Math.round(item.valor * 100), 0) / 100;
  const texto = valor => String(valor ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const data = iso => iso ? iso.split('-').reverse().join('/') : 'Sem data';
  const titulos = {
    entrada:'Recebimento', estorno:'Estorno', bv:'BV pago', nf:'NF registrada',
    comissao:'Comissão paga', folha:'Folha de custos', banda:'Despesa da banda',
    ajuste:'Ajuste de comissão', outras:'Outra saída'
  };

  function filtrar(itens, base, mes, categoria, busca) {
    const termo = normalizar(busca.trim());
    return itens.filter(i => {
      const ref = base === 'evento' ? i.dataEvento : i.data;
      if (mes && ref.slice(5,7) !== mes) return false;
      if (categoria && i.categoria !== categoria) return false;
      return !termo || normalizar([i.evento,i.idEvento,i.id,i.pessoa,i.detalhe,i.fechamento].join(' ')).includes(termo);
    });
  }

  function agruparBV(itens) {
    const grupos = new Map();
    for (const item of itens) {
      if (item.categoria !== 'bv') continue;
      const chave = item.chave || '';
      if (!grupos.has(chave)) grupos.set(chave, {nome:item.pessoa || 'Destinatário não identificado',itens:[]});
      grupos.get(chave).itens.push(item);
    }
    return [...grupos.values()].map(g => ({...g,total:reais(g.itens)})).sort((a,b) => b.total - a.total);
  }

  function movimento(item) {
    const {categoria, pessoa, evento, idEvento, id, detalhe, comprovante, dataEvento, statusEvento} = item;
    const titulo = evento || detalhe || pessoa || titulos[categoria];
    const destino = categoria === 'bv' && !pessoa ? 'Destinatário não identificado' : pessoa;
    const classe = categoria === 'entrada' ? 'entrada' : categoria === 'estorno' ? 'estorno' : 'saida';
    const dataMov = item.dataOriginal ? 'Data original · fechamento sem data' :
      categoria === 'nf' ? 'Registro automático' : categoria === 'comissao' ? 'Fechamento' : 'Movimentação';
    return `<article class="movimento">
      <div class="linha">
        <span class="etiqueta ${classe}">${titulos[categoria]}</span>
        <time datetime="${texto(item.data)}">${data(item.data)}</time>
        <strong class="valor">${moeda(item.valor)}</strong>
      </div>
      <h3>${texto(titulo)}</h3>
      ${destino && destino !== titulo ? `<p>${texto(destino)}</p>` : ''}
      ${categoria === 'nf' ? `<p>Evento em ${data(dataEvento)} · Registro automático</p>` : ''}
      <details>
        <summary>Detalhes</summary>
        <dl>
          <dt>Movimento</dt><dd>${texto(id)}</dd>
          <dt>${dataMov}</dt><dd>${data(item.data)}</dd>
          ${idEvento ? `<dt>Evento</dt><dd>${texto(idEvento)} · ${data(dataEvento)}${statusEvento === 'CANCELADO' ? ' · Cancelado' : ''}</dd>` : ''}
          ${item.fechamento ? `<dt>Fechamento</dt><dd>${texto(item.fechamento)}</dd>` : ''}
          ${detalhe && detalhe !== titulo ? `<dt>Descrição</dt><dd>${texto(detalhe)}</dd>` : ''}
        </dl>
        <div class="links">
          ${comprovante ? `<a href="${texto(comprovante)}" target="_blank" rel="noopener noreferrer">Abrir comprovante ↗</a>` : '<span>Sem comprovante vinculado</span>'}
          ${idEvento ? `<a href="./central-financeira.html?mode=fiscalizacao&amp;idEvento=${encodeURIComponent(idEvento)}">Ver na Fiscalização</a>` : ''}
        </div>
      </details>
    </article>`;
  }

  function resumo(itens, visao, categoria = '') {
    const soma = cat => reais(itens.filter(i => i.categoria === cat));
    const entradas = soma('entrada');
    const estornos = soma('estorno');
    const saidas = reais(itens.filter(i => !['entrada','estorno'].includes(i.categoria)));
    const valores = categoria && visao === 'movimentos' ? [[titulos[categoria],reais(itens)]] : visao === 'bv'
      ? [['BV pago',saidas], ['Sem destinatário identificado',reais(itens.filter(i=>!i.chave))]]
      : visao === 'nf' ? [['NF registrada',saidas]]
        : [['Recebimentos',entradas],['Estornos',estornos],['Saídas registradas',saidas],['Saldo do recorte',entradas-estornos-saidas]];
    return valores.map(([titulo,valor])=>`<div><span>${titulo}</span><strong>${moeda(valor)}</strong></div>`).join('');
  }

  const el = id => document.getElementById(id);
  let dados;
  let visao = 'movimentos';
  let limite = 30;
  let consulta = 0;
  const anoInicial = String(new Date().getFullYear());

  function orientarConsulta() {
    const porEvento = el(visao === 'pessoa' ? 'pessoaBase' : 'base').value === 'evento';
    const notas = {
      movimentos: 'Entradas, estornos e saídas processadas.',
      pessoa: 'Ganhos do período, incluindo os adicionais.',
      bv: 'Pagamentos agrupados por parceiro.',
      nf: 'Notas fiscais registradas no cadastro do evento.'
    };
    const referencia = porEvento
      ? (visao === 'pessoa' ? 'Ganhos dos eventos do período, independentemente da data de pagamento.' :
        'Eventos do período, inclusive com lançamentos em outro ano. Despesas avulsas ficam fora da consulta.')
      : notas[visao];
    el('guiaHistorico').textContent = referencia;
  }

  function renderizar() {
    if (!dados || visao === 'pessoa') return;
    const itens = filtrar(dados.itens, dados.base, el('mes').value, el('categoria').value, el('busca').value);
    const grupos = visao === 'bv' ? agruparBV(itens) : [];
    const lista = visao === 'bv' ? grupos : itens;
    const pagina = lista.slice(0,limite);
    el('resumo').innerHTML = resumo(itens,visao,el('categoria').value);
    const notas = [];
    if (dados.base === 'evento' && visao !== 'movimentos') notas.push(visao === 'bv' ? 'Pagamentos agrupados por parceiro.' : 'Notas fiscais registradas no cadastro do evento.');
    if (itens.some(i=>i.categoria === 'nf')) notas.push('A NF é registrada automaticamente no cadastro. O lançamento não comprova o pagamento do imposto.');
    if (itens.some(i=>i.dataOriginal)) notas.push('Comissões sem data de fechamento usam a data original do movimento.');
    if (dados.semData || dados.semValor) notas.push('Há registros sem data de referência ou valor válido fora do recorte.');
    el('nota').textContent = notas.join(' ');
    el('resultado').innerHTML = !lista.length ? '<p class="vazio">Nenhum lançamento neste recorte.</p>' :
      `<h2>${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}</h2>` +
      (visao === 'bv' ? pagina.map(g=>`<details class="grupo">
        <summary><span>${texto(g.nome)}<small>${g.itens.length} ${g.itens.length === 1 ? 'baixa' : 'baixas'}</small></span>
          <strong>${moeda(g.total)}</strong></summary>
        ${g.itens.map(movimento).join('')}
      </details>`).join('') : pagina.map(movimento).join(''));
    el('mais').hidden = lista.length <= limite;
  }

  function atualizarFiltros() {
    limite = 30;
    renderizar();
  }

  async function carregar() {
    orientarConsulta();
    const id = ++consulta;
    const ano = el('ano').value || anoInicial;
    const base = el('base').value;
    dados = null;
    el('resumo').replaceChildren();
    el('resultado').replaceChildren();
    el('nota').textContent = '';
    el('mais').hidden = true;
    el('estado').textContent = 'Consultando movimentações…';
    try {
      const resposta = await Auth.apiCall('consultarHistoricoFinanceiro', {ano, base});
      if (id !== consulta) return;
      if (!resposta?.sucesso || !Array.isArray(resposta.itens)) throw new Error('Consulta indisponível');
      dados = resposta;
      el('ano').replaceChildren(...resposta.anos.map(a => new Option(a,a)));
      el('ano').value = ano;
      el('estado').textContent = '';
      atualizarFiltros();
    } catch (erro) {
      if (id === consulta) el('estado').textContent = 'Não foi possível consultar o histórico. Tente atualizar.';
    }
  }

  function mudarVisao(nova) {
    visao = nova;
    orientarConsulta();
    document.querySelectorAll('[data-visao]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.visao === visao)));
    el('movimentos').hidden = visao === 'pessoa';
    el('pessoas').hidden = visao !== 'pessoa';
    el('estado').hidden = visao === 'pessoa';
    if (visao === 'pessoa') {
      window.HistoricoPessoa.abrir();
      return;
    }
    el('categoria').value = visao === 'movimentos' ? '' : visao;
    el('categoria').disabled = visao !== 'movimentos';
    atualizarFiltros();
  }

  async function iniciar() {
    try {
      const auth = await Auth.apiCall('verificarUsuario');
      if (!auth?.ok || normalizar(auth.user?.perfil).trim() !== 'proprietario') {
        el('estado').textContent = 'Acesso exclusivo do proprietário.';
        return;
      }
    } catch (erro) {
      el('estado').textContent = 'Entre novamente pelo menu para consultar o histórico.';
      return;
    }
    el('consulta').hidden = false;
    el('ano').add(new Option(anoInicial,anoInicial));
    for (let mes = 1; mes <= 12; mes++) {
      const nome = new Date(Number(anoInicial),mes-1,1).toLocaleDateString('pt-BR',{month:'long'});
      el('mes').add(new Option(nome,String(mes).padStart(2,'0')));
    }
    el('ano').onchange = el('base').onchange = el('atualizar').onclick = carregar;
    el('mes').onchange = el('categoria').onchange = el('busca').oninput = atualizarFiltros;
    el('mais').onclick = () => { limite += 30; renderizar(); };
    document.querySelectorAll('[data-visao]').forEach(b => b.onclick = () => mudarVisao(b.dataset.visao));
    window.lucide?.createIcons();
    await carregar();
  }

  window.addEventListener('DOMContentLoaded',iniciar);
  return {filtrar, agruparBV, movimento, resumo, texto, moeda, data, orientarConsulta};
})();
