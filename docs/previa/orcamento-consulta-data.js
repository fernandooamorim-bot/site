(function () {
  'use strict';

  function normalizarData(valor) {
    const texto = String(valor || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(texto)) return texto.split('/').reverse().join('-');
    return '';
  }

  function iniciar({ campo, painel, status, resultados, tentar, verPropostas, consultar, abrirHistorico }) {
    let consultaAtual = 0;
    let espera;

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
      let timeout;
      try {
        const resposta = await Promise.race([
          consultar(data),
          new Promise(function (_, rejeitar) {
            timeout = setTimeout(rejeitar, 10000);
          })
        ]);
        if (id !== consultaAtual || campo.value !== data) return;
        if (!resposta || !resposta.sucesso) throw new Error('Consulta indisponível');
        const { agenda, propostas } = resposta;
        status.textContent = agenda && propostas ? 'Consulta concluída.' : 'Consulta incompleta.';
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
      } catch (_) {
        if (id !== consultaAtual || campo.value !== data) return;
        status.textContent = 'Não foi possível consultar esta data agora.';
        tentar.hidden = false;
      } finally {
        clearTimeout(timeout);
      }
    }

    function atualizar() {
      const id = ++consultaAtual;
      clearTimeout(espera);
      const data = campo.value;
      painel.hidden = !data;
      resultados.replaceChildren();
      tentar.hidden = true;
      verPropostas.hidden = true;
      status.textContent = data ? 'Consultando agenda e propostas…' : '';
      if (data) espera = setTimeout(function () { carregar(data, id); }, 200);
    }

    campo.addEventListener('change', atualizar);
    tentar.addEventListener('click', atualizar);
    verPropostas.addEventListener('click', function () { abrirHistorico(campo.value); });
    atualizar();
    return atualizar;
  }

  window.OrcamentoConsultaData = { iniciar, normalizarData };
})();
