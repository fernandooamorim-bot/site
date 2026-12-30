window.HistoricoPessoa = (() => {
  const el = id => document.getElementById('pessoa' + id);
  let pessoas = [];
  let periodo;
  let consulta = 0;
  let iniciado = false;

  function intervalo(tipo, ano, mes, inicio, fim) {
    if (tipo === 'intervalo') return {inicio, fim};
    if (tipo === 'ano') return {inicio:ano + '-01-01', fim:ano + '-12-31'};
    const ultimo = new Date(Number(ano), Number(mes), 0).getDate();
    return {inicio:ano + '-' + mes + '-01', fim:ano + '-' + mes + '-' + ultimo};
  }

  function grupoHtml(grupo) {
    const {texto, moeda, data} = window.HistoricoFinanceiro;
    const nota = grupo.titulo === 'Apurado na folha'
      ? 'Por data do evento. A folha registra o custo, sem confirmar o pagamento individual.' : '';
    const itens = grupo.itens.map(item => `<article class="movimento">
      <div class="linha">
        <time datetime="${texto(item.data)}">${data(item.data)}</time>
        <strong class="valor">${moeda(item.valor)}</strong>
      </div>
      <h3>${texto(item.descricao)}</h3>
      <p>${item.detalhes.map(texto).join(' · ')}</p>
      <div class="links">
        <span>${texto(item.id)}</span>
        ${item.comprovante ? `<a href="${texto(item.comprovante)}" target="_blank" rel="noopener noreferrer">Abrir comprovante ↗</a>` : ''}
      </div>
    </article>`).join('');
    return `<details class="grupo">
      <summary><span>${texto(grupo.titulo)}<small>${grupo.itens.length} ${grupo.itens.length === 1 ? 'registro' : 'registros'}</small></span>
        <strong>${moeda(grupo.total)}</strong></summary>
      <p>${nota}</p>${itens}
    </details>`;
  }

  function listarPessoas(selecionada) {
    const nome = el('Nome');
    const categoria = el('Categoria').value;
    const normalizar = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const busca = normalizar(el('Busca').value);
    const filtradas = pessoas.filter(p => (!categoria || p.perfil === categoria) && normalizar(p.nome).includes(busca));
    nome.replaceChildren(new Option(filtradas.length ? 'Selecione uma pessoa' : 'Nenhuma pessoa encontrada', ''));
    for (const opcao of el('Categoria').options) {
      if (!opcao.value) continue;
      const grupo = document.createElement('optgroup');
      grupo.label = opcao.text;
      for (const pessoa of filtradas.filter(p => p.perfil === opcao.value)) {
        const id = pessoa.id ? ' · ' + pessoa.id : ' · Por nome';
        grupo.append(new Option(pessoa.nome + id, pessoa.chave));
      }
      if (grupo.children.length) nome.append(grupo);
    }
    nome.disabled = !filtradas.length;
    if (filtradas.some(p => p.chave === selecionada)) nome.value = selecionada;
    if (filtradas.length === 1) nome.value = filtradas[0].chave;
    renderizar();
  }

  function renderizar() {
    const pessoa = pessoas.find(p => p.chave === el('Nome').value);
    const {texto, moeda, data} = window.HistoricoFinanceiro;
    el('Resultado').replaceChildren();
    if (!pessoa) return;
    const porEvento = periodo.base === 'evento';
    const estatisticas = pessoa.estatisticas;
    const meses = estatisticas?.meses.map(m => new Date(2000,m-1,1).toLocaleDateString('pt-BR',{month:'long'}));
    el('Resultado').innerHTML = `<div class="pessoa-cabecalho">
      <div><h2>${texto(pessoa.nome)}</h2>
        <p>${texto(pessoa.perfil)} · ${data(periodo.inicio)} a ${data(periodo.fim)}</p>
      </div>
      <button type="button" id="pessoaPdf">Gerar relatório individual em PDF</button>
    </div>
    ${pessoa.id ? '' : '<p>Identificação pelo nome informado nos lançamentos. Confira possíveis homônimos.</p>'}
    ${pessoa.ganhos != null ? `<div class="pessoa-total"><span>Total de ganhos</span><strong>${moeda(pessoa.ganhos)}</strong></div>` : ''}
    ${pessoa.grupos.some(g => g.categoria === 'folha') ? '<p>O total inclui os valores apurados na folha por data do evento. A folha não confirma o pagamento individual.</p>' : ''}
    ${estatisticas ? `<div class="pessoa-anos">
      <span>Média mensal de ganhos · <strong>${moeda(estatisticas.media)}</strong> · 12 meses</span>
      <span>Maior valor mensal · ${meses.join(', ')} · <strong>${moeda(estatisticas.maior)}</strong></span>
    </div>` : ''}
    ${pessoa.semFechamento ? `<p>Comissões pela data do lançamento, sem confirmação da data do pagamento · ${moeda(pessoa.semFechamento)}</p>` : ''}
    ${pessoa.anos ? `<div class="pessoa-anos">
      <p>Comissões por ano ${porEvento ? 'do pagamento' : 'do evento'}</p>
      ${pessoa.anos.map(a => `<span>${texto(a.ano)} · <strong>${moeda(a.valor)}</strong></span>`).join('')}
    </div>` : ''}
    ${pessoa.grupos.filter(g => g.categoria !== 'fechamento').map(grupoHtml).join('')}
    <p id="pessoaPdfEstado" role="status"></p>`;
    el('Pdf').onclick = () => baixarPdf(pessoa);
  }

  async function baixarPdf(pessoa) {
    const botao = el('Pdf');
    const estado = el('PdfEstado');
    botao.disabled = true;
    botao.textContent = 'Gerando PDF…';
    estado.textContent = '';
    try {
      const resposta = await Auth.apiCall('consultarHistoricoPessoa', {
        ...periodo, pdf:'1', chave:pessoa.chave, revisao:pessoa.revisao
      });
      if (!botao.isConnected || document.getElementById('pessoas').hidden) return;
      if (resposta?.atualizar) {
        estado.textContent = 'Os dados mudaram. Atualize a consulta e confira os valores antes de gerar o PDF.';
        return;
      }
      if (!resposta?.sucesso || !resposta.pdf?.startsWith('JVBERi0')) throw new Error('PDF indisponível');
      const bytes = Uint8Array.from(atob(resposta.pdf), c => c.charCodeAt(0));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
      link.download = 'Relatorio-' + pessoa.nome.replace(/[^\p{L}\p{N}]+/gu, '-') + '-' + periodo.inicio + '-' + periodo.fim + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (_) {
      estado.textContent = 'Não foi possível gerar o PDF. Tente novamente.';
    } finally {
      botao.disabled = false;
      botao.textContent = 'Gerar relatório individual em PDF';
    }
  }

  async function carregar() {
    window.HistoricoFinanceiro.orientarConsulta();
    const atual = ++consulta;
    const tipo = el('Periodo').value;
    const personalizado = tipo === 'intervalo';
    el('AnoCampo').hidden = personalizado;
    el('MesCampo').hidden = tipo !== 'mes';
    el('InicioCampo').hidden = el('FimCampo').hidden = !personalizado;
    const nome = el('Nome');
    const selecionada = nome.value;
    nome.disabled = true;
    pessoas = [];
    el('Resultado').replaceChildren();
    periodo = {
      base:el('Base').value,
      ...intervalo(tipo, el('Ano').value, el('Mes').value, el('Inicio').value, el('Fim').value)
    };
    if (!periodo.inicio || !periodo.fim || periodo.inicio > periodo.fim) {
      el('Estado').textContent = 'Confira as datas de início e fim.';
      return;
    }
    el('Estado').textContent = 'Consultando pagamentos e folhas…';
    try {
      const resposta = await Auth.apiCall('consultarHistoricoPessoa', periodo);
      if (atual !== consulta) return;
      if (!resposta?.sucesso || !Array.isArray(resposta.pessoas)) throw new Error('Consulta indisponível');
      pessoas = resposta.pessoas;
      listarPessoas(selecionada);
      el('Estado').textContent = [pessoas.length ? '' : 'Nenhuma pessoa encontrada neste período.', ...resposta.avisos].join(' ');
    } catch (_) {
      if (atual === consulta) el('Estado').textContent = 'Não foi possível consultar o período. Tente atualizar.';
    }
  }

  function abrir() {
    if (iniciado) return;
    iniciado = true;
    const ano = document.getElementById('ano');
    const mes = document.getElementById('mes');
    el('Ano').replaceChildren(...Array.from(ano.options, o => new Option(o.text, o.value)));
    el('Ano').value = ano.value;
    el('Mes').replaceChildren(...Array.from(mes.options).slice(1).map(o => new Option(o.text, o.value)));
    el('Mes').value = mes.value || String(new Date().getMonth() + 1).padStart(2,'0');
    el('Inicio').value = ano.value + '-01-01';
    el('Fim').value = ano.value + '-12-31';
    for (const campo of ['Base','Periodo','Ano','Mes','Inicio','Fim']) el(campo).onchange = carregar;
    el('Nome').onchange = renderizar;
    el('Categoria').onchange = el('Busca').oninput = () => listarPessoas(el('Nome').value);
    el('Atualizar').onclick = carregar;
    carregar();
  }

  return {abrir, intervalo, grupoHtml};
})();
