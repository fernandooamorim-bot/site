// A busca é acionada pela digitação. Selecionar um resultado só altera o formulário.
window.EdicaoVinculos = (() => {
  const campos = [];
  const indices = new Map();

  function normalizar(texto) {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function carregar(vinculos) {
    indices.clear();
    for (const [acao, lista] of [
      ['buscarContratantesVinculo', vinculos?.contratantes],
      ['buscarEnderecosVinculo', vinculos?.locais]
    ]) {
      if (Array.isArray(lista)) indices.set(acao, lista.map(item => ({item, chave:normalizar(item.nome)})));
    }
  }

  function consultar(acao, nome, limit) {
    const indice = indices.get(acao);
    if (!indice) return Auth.apiCall(acao, {q:nome, limit});
    const termo = normalizar(nome);
    return indice.filter(r => r.chave.includes(termo))
      .map(r => ({...r.item, exato:r.chave === termo}))
      .sort((a,b) => Number(b.exato) - Number(a.exato))
      .slice(0, limit);
  }
  const porId = id => document.getElementById(id);

  function configurar({campo, acao, selecionar, criar, completar}) {
    const input = porId(campo);
    const lista = porId(campo + 'Sugestoes');
    const wrapper = input.parentNode;
    let timer;
    let sequencia = 0;
    let criando = false;

    function fechar() {
      clearTimeout(timer);
      sequencia++;
      lista.replaceChildren();
      lista.classList.remove('show');
      input.setAttribute('aria-expanded', 'false');
    }
    campos.push(fechar);

    function mensagem(texto) {
      const aviso = document.createElement('div');
      aviso.className = 'autocomplete-item autocomplete-status';
      aviso.textContent = texto;
      lista.append(aviso);
    }

    function opcao(texto, escolher) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'autocomplete-item';
      botao.textContent = texto;
      // Mantém a lista aberta até o clique também no Safari.
      botao.onmousedown = e => e.preventDefault();
      botao.onclick = () => {
        fechar();
        escolher();
      };
      lista.append(botao);
    }

    function mostrar(nome, resultados) {
      lista.replaceChildren();
      if (!resultados.length) mensagem('Nenhum cadastro ativo encontrado.');
      for (const item of resultados) {
        const detalhe = item.detalhe ? ' · ' + item.detalhe : '';
        opcao(item.nome + detalhe + ' · #' + item.id, () => {
          selecionar(item.id, item.nome);
          if (criar) input.focus();
        });
      }
      if (criar && !resultados.some(item => item.exato)) {
        opcao('Cadastrar e vincular “' + nome + '”', async () => {
          if (criando) return;
          criando = true;
          try { await criar(nome); } finally { criando = false; }
        });
        opcao('Preencher cadastro completo', () => completar(nome));
      }
    }

    function buscar() {
      fechar();
      const nome = input.value.trim();
      if (!nome || input.readOnly || input.disabled || criando) return;
      lista.classList.add('show');
      input.setAttribute('aria-expanded', 'true');
      if (nome.length < 2) {
        mensagem('Digite mais uma letra para buscar.');
        return;
      }
      if (indices.has(acao)) {
        mostrar(nome, consultar(acao, nome, 12));
        return;
      }
      mensagem('Buscando…');
      const atual = sequencia;
      timer = setTimeout(async () => {
        try {
          const resultados = await consultar(acao, nome, 12);
          if (atual !== sequencia || input.value.trim() !== nome || input.readOnly) return;
          if (!Array.isArray(resultados)) throw new Error('Busca indisponível');
          mostrar(nome, resultados);
        } catch (_) {
          if (atual !== sequencia) return;
          lista.replaceChildren();
          mensagem('Não foi possível buscar. Tente novamente.');
          opcao('Tentar novamente', buscar);
        }
      }, 250);
    }

    input.addEventListener('input', buscar);
    input.addEventListener('click', () => {
      if (!lista.classList.contains('show')) buscar();
    });
    wrapper.addEventListener('focusout', e => {
      if (!wrapper.contains(e.relatedTarget)) fechar();
    });
    wrapper.addEventListener('keydown', e => {
      if (e.key === 'Escape' && lista.classList.contains('show')) {
        e.preventDefault();
        e.stopPropagation();
        fechar();
        input.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const opcoes = [input, ...lista.querySelectorAll('button')];
      if (opcoes.length === 1) return;
      e.preventDefault();
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      opcoes[(opcoes.indexOf(e.target) + passo + opcoes.length) % opcoes.length].focus();
    });
    document.addEventListener('pointerdown', e => {
      if (!wrapper.contains(e.target)) fechar();
    });
  }

  return {configurar, carregar, consultar, invalidar:acao => indices.delete(acao), fechar:() => campos.forEach(fechar => fechar())};
})();
