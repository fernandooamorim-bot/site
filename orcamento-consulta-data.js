(function () {
  'use strict';

  function normalizarData(valor) {
    const texto = String(valor || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(texto)) return texto.split('/').reverse().join('-');
    return '';
  }

  function normalizarTelefone(valor) {
    let digitos = String(valor || '').replace(/\D/g, '');
    if (/^55\d{10,11}$/.test(digitos)) digitos = digitos.slice(2);
    return /^\d{10,11}$/.test(digitos) ? digitos : '';
  }

  function normalizarNome(valor) {
    return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().split(/[^\p{L}\p{N}]+/u)
      .filter(parte => parte && !/^(de|da|do|das|dos|e)$/.test(parte));
  }

  function nomesCoincidem(a, b) {
    if (a.length < 2 || b.length < 2 || a[0] !== b[0] || a[a.length - 1] !== b[b.length - 1]) {
      return false;
    }
    // Os nomes intermediários informados precisam existir e manter a ordem no nome mais longo.
    const [menor, maior] = a.length <= b.length ? [a, b] : [b, a];
    const intermediarios = maior.slice(1, -1);
    let proximo = 0;
    return menor.slice(1, -1).every(parte => {
      const indice = intermediarios.indexOf(parte, proximo);
      proximo = indice + 1;
      return indice >= 0;
    });
  }

  function encontrarCoincidencias(propostas, contato) {
    const telefone = normalizarTelefone(contato.telefone);
    const nome = normalizarNome(contato.nome);
    const mesmosTelefones = telefone ? propostas.filter(item => normalizarTelefone(item.telefone) === telefone) : [];
    if (mesmosTelefones.length) return { tipo: 'telefone', itens: mesmosTelefones };
    const mesmosNomes = nome.length >= 2 ? propostas.filter(item => nomesCoincidem(nome, normalizarNome(item.nome))) : [];
    return { tipo: 'nome', itens: mesmosNomes };
  }

  async function comPrazo(consulta) {
    let timeout;
    try {
      return await Promise.race([
        consulta,
        new Promise((_, rejeitar) => {
          timeout = setTimeout(() => rejeitar(new Error('Consulta demorou demais')), 10000);
        })
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function mostrarStatus(elemento, texto, carregando = false) {
    if (elemento.textContent !== texto) elemento.textContent = texto;
    elemento.classList.toggle('consulta-carregando', carregando);
  }

  function iniciar({ campo, painel, status, resultados, tentar, verPropostas, consultar, abrirHistorico, contato }) {
    let consultaAtual = 0;
    let espera;
    let diaConfirmado = false;
    let falhaDia = '';
    let listaDia;
    let buscaContato;

    function mostrarGrupo(titulo, grupo, montarTexto) {
      const bloco = document.createElement('div');
      const subtitulo = document.createElement('strong');
      subtitulo.textContent = titulo + (grupo ? ' (' + grupo.total + ')' : '');
      bloco.append(subtitulo);
      if (!grupo || !grupo.itens.length) {
        const aviso = document.createElement('p');
        aviso.textContent = grupo ? 'Nenhum registro nesta data.' : 'Consulta indisponível agora.';
        bloco.append(aviso);
      } else {
        const lista = document.createElement('ul');
        grupo.itens.forEach(function (item) {
          const linha = document.createElement('li');
          linha.textContent = montarTexto(item);
          lista.append(linha);
        });
        bloco.append(lista);
        if (grupo.total > grupo.itens.length) {
          const mais = document.createElement('p');
          mais.textContent = 'Mais ' + (grupo.total - grupo.itens.length) + ' nesta data.';
          bloco.append(mais);
        }
      }
      resultados.append(bloco);
    }

    async function carregar(data, id) {
      try {
        const resposta = await comPrazo(consultar(data));
        if (id !== consultaAtual || campo.value !== data) return;
        if (!resposta || !resposta.sucesso) throw new Error('Consulta indisponível');
        const { agenda, propostas } = resposta;
        mostrarGrupo('Agenda', agenda, function (item) {
          const nome = item.nome && item.nome !== item.tipo ? item.nome : '';
          const local = item.local === 'N/A' ? '' : item.local;
          return [item.tipo, nome, item.hora || 'Horário não informado', local].filter(Boolean).join(' · ');
        });
        mostrarGrupo('Propostas', propostas, function (item) {
          const situacoes = { ABERTA: 'Aberta', FECHADA: 'Fechada', REVISAR: 'Revisar', EVENTO_CANCELADO: 'Evento cancelado' };
          return [item.numero, item.nome, situacoes[item.status]].filter(Boolean).join(' · ');
        });
        tentar.hidden = !!(agenda && propostas);
        verPropostas.hidden = !(propostas && propostas.total > 0);
        if (propostas?.total === 0) listaDia = [];
      } catch (_) {
        if (id !== consultaAtual || campo.value !== data) return;
        falhaDia = 'Não foi possível consultar esta data agora.';
        tentar.hidden = false;
      } finally {
        if (id === consultaAtual && campo.value === data) {
          diaConfirmado = true;
          if (contato) verificarContato();
          else mostrarStatus(status, falhaDia);
        }
      }
    }

    async function carregarTodasPropostas(data, id) {
      const itens = [];
      do {
        const pagina = await comPrazo(contato.listar(data, itens.length));
        if (id !== consultaAtual || campo.value !== data) return null;
        if (!pagina?.sucesso || !Array.isArray(pagina.orcamentos) || pagina.offset !== itens.length) {
          throw new Error('Histórico indisponível');
        }
        itens.push(...pagina.orcamentos);
        if (itens.length >= pagina.total) return itens;
        if (!pagina.orcamentos.length) throw new Error('Histórico incompleto');
      } while (true);
    }

    function verificarContato() {
      if (!contato) return;
      const data = campo.value;
      const nome = contato.nome.value;
      const telefone = contato.telefone.value;
      const podeConsultar = !!data && (!!normalizarTelefone(telefone) || normalizarNome(nome).length >= 2);
      contato.painel.hidden = true;
      contato.resultados.replaceChildren();
      contato.tentar.hidden = true;
      if (!diaConfirmado) return;
      if (!podeConsultar) {
        mostrarStatus(status, falhaDia);
        return;
      }
      if (!listaDia) {
        mostrarStatus(status, 'Verificando propostas deste contato…', true);
        if (buscaContato) return;
        const id = consultaAtual;
        buscaContato = carregarTodasPropostas(data, id).then(function (propostas) {
          if (id !== consultaAtual || campo.value !== data) return;
          buscaContato = null;
          listaDia = propostas;
          verificarContato();
        }).catch(function () {
          if (id !== consultaAtual || campo.value !== data) return;
          buscaContato = null;
          mostrarStatus(status, falhaDia);
          if (!normalizarTelefone(contato.telefone.value) && normalizarNome(contato.nome.value).length < 2) return;
          contato.painel.hidden = false;
          mostrarStatus(contato.status, 'Não foi possível verificar as propostas deste contato.');
          contato.tentar.hidden = false;
        });
        return;
      }

      const { tipo, itens } = encontrarCoincidencias(listaDia, { nome, telefone });
      mostrarStatus(status, falhaDia);
      contato.painel.hidden = false;
      mostrarStatus(contato.status, itens.length
        ? (tipo === 'telefone' ? 'Já existe proposta com este telefone nesta data.' : 'Possível coincidência pelo nome nesta data.')
        : 'Nenhuma proposta correspondente ao contato nesta data.');
      itens.slice(0, 5).forEach(function (item) {
        const linha = document.createElement('li');
        const resumo = document.createElement('span');
        resumo.textContent = [item.numeroOrcamento, item.nome, item.local].filter(Boolean).join(' · ');
        const botao = document.createElement('button');
        botao.className = 'btn';
        botao.type = 'button';
        botao.textContent = 'Ver proposta';
        botao.setAttribute('aria-label', 'Ver proposta ' + item.numeroOrcamento);
        botao.addEventListener('click', () => abrirHistorico(data, item.numeroOrcamento));
        linha.append(resumo, botao);
        contato.resultados.append(linha);
      });
      if (itens.length > 5) {
        const linha = document.createElement('li');
        linha.textContent = 'Consulte o histórico para ver todas as propostas da data.';
        contato.resultados.append(linha);
      }
    }

    function atualizar() {
      const id = ++consultaAtual;
      clearTimeout(espera);
      diaConfirmado = false;
      falhaDia = '';
      listaDia = null;
      buscaContato = null;
      const data = campo.value;
      painel.hidden = !data;
      resultados.replaceChildren();
      tentar.hidden = true;
      verPropostas.hidden = true;
      mostrarStatus(status, data ? 'Consultando agenda e propostas…' : '', !!data);
      verificarContato();
      if (data) espera = setTimeout(function () { carregar(data, id); }, 200);
    }

    campo.addEventListener('change', atualizar);
    tentar.addEventListener('click', atualizar);
    verPropostas.addEventListener('click', function () { abrirHistorico(campo.value); });
    if (contato) {
      contato.nome.addEventListener('input', verificarContato);
      contato.telefone.addEventListener('input', verificarContato);
      contato.tentar.addEventListener('click', verificarContato);
    }
    atualizar();
    return atualizar;
  }

  window.OrcamentoConsultaData = { iniciar, normalizarData, normalizarTelefone };
})();
