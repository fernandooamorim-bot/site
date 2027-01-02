// A proposta fica na aba atual. A URL transporta apenas o identificador da consulta.
const PropostaPrecificador = (() => {
  const chave = 'fa.proposta.precificador';
  const pacotes = ['Pocket', 'Gold', 'Premium', 'Debut'];
  const campos = ['nome', 'telefone', 'dataEvento', 'local', 'observacoes'];
  const el = id => document.getElementById(id);
  const usuario = () => (localStorage.getItem('auth_email') || '').trim().toLowerCase();
  const moeda = valor => Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  let consulta;
  let preco;
  let minimo;

  function ler(id) {
    if (!id) return null;
    try {
      const dados = JSON.parse(sessionStorage.getItem(chave));
      if (dados?.id === id && dados.usuario === usuario() && pacotes.includes(dados.pacote)) {
        return dados;
      }
    } catch {
      return null;
    }
    return null;
  }

  function abrir(pacote, aviso) {
    try {
      const dados = {
        id: crypto.randomUUID(),
        usuario: usuario(),
        pacote,
        campos: Object.fromEntries(campos.map(id => [id, el(id).value])),
        valores: Object.fromEntries(pacotes.filter(p => el('prop' + p).checked)
          .map(p => [p, el('valor' + p).value]))
      };
      sessionStorage.setItem(chave, JSON.stringify(dados));
      history.replaceState({ ...history.state, consultaPreco: dados.id }, '');
      location.assign('precificador-show.html?proposta=' + dados.id);
    } catch {
      aviso.textContent = 'Não foi possível guardar a proposta nesta aba. Digite o valor manualmente.';
    }
  }

  function iniciarFormulario({ sincronizar, atualizar, formatar }) {
    el('orientacaoPreco').hidden = false;
    const limites = new Map();
    const controles = new Map();
    function conferir(pacote) {
      const campo = el('valor' + pacote);
      const { botao, aviso } = controles.get(pacote);
      botao.hidden = !el('prop' + pacote).checked;
      const limite = limites.get(pacote);
      const valor = Number(formatar(campo.value).replace(/\./g, '').replace(',', '.'));
      aviso.textContent = campo.value.trim() && valor < limite
        ? 'Abaixo do mínimo simulado para ' + pacote + ' (' + moeda(limite) + ').'
        : '';
    }

    for (const pacote of pacotes) {
      const selecao = el('prop' + pacote);
      const campo = el('valor' + pacote);
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'btn simular-preco';
      botao.textContent = 'Simular preço · ' + pacote;
      const aviso = document.createElement('p');
      aviso.className = 'aviso-preco';
      aviso.setAttribute('role', 'status');
      botao.onclick = () => abrir(pacote, aviso);
      controles.set(pacote, { botao, aviso });
      campo.after(botao, aviso);
      selecao.addEventListener('change', () => {
        if (!selecao.checked) limites.delete(pacote);
        conferir(pacote);
      });
      campo.addEventListener('input', () => conferir(pacote));
      conferir(pacote);
    }
    el('btnLimpar').addEventListener('click', () => {
      limites.clear();
      pacotes.forEach(conferir);
    });

    function recuperar() {
      const id = history.state?.consultaPreco || new URLSearchParams(location.search).get('retorno');
      const dados = ler(id);
      if (!dados) return;
      sessionStorage.removeItem(chave);
      history.replaceState({ ...history.state, consultaPreco: null }, '', location.pathname);
      for (const campo of campos) el(campo).value = dados.campos[campo];
      for (const pacote of pacotes) {
        const selecao = el('prop' + pacote);
        selecao.checked = Object.hasOwn(dados.valores, pacote);
        sincronizar(selecao.id, 'valor' + pacote);
        el('valor' + pacote).value = dados.valores[pacote] || '';
      }
      const destino = el('valor' + dados.pacote);
      if (dados.preco > 0) destino.value = formatar(dados.preco.toFixed(2));
      if (dados.minimo > 0) limites.set(dados.pacote, dados.minimo);
      pacotes.forEach(conferir);
      atualizar();
      destino.focus({ preventScroll: true });
      destino.select();
      destino.scrollIntoView({ block: 'center' });
    }
    // O navegador pode restaurar os campos antigos depois do DOMContentLoaded.
    window.addEventListener('pageshow', () => requestAnimationFrame(recuperar));
  }

  function voltar(aplicar) {
    const dados = ler(consulta.id);
    if (!dados) return;
    const atual = dados.valores[dados.pacote].trim();
    if (aplicar && atual && !confirm('Substituir R$ ' + atual + ' por ' + moeda(preco) + ' no ' + dados.pacote + '?')) return;
    dados.minimo = minimo;
    if (aplicar) dados.preco = preco;
    sessionStorage.setItem(chave, JSON.stringify(dados));
    if (document.referrer && new URL(document.referrer).pathname.endsWith('/form-orcamento.html')) {
      history.back();
    } else {
      location.replace('form-orcamento.html?retorno=' + dados.id);
    }
  }

  function iniciarPrecificador(email) {
    const id = new URLSearchParams(location.search).get('proposta');
    consulta = ler(id);
    if (!consulta || !email || consulta.usuario !== email.trim().toLowerCase()) {
      consulta = null;
      return;
    }
    const nome = consulta.campos.nome.trim();
    el('destinoProposta').textContent = (nome ? 'Proposta de ' + nome : 'Proposta') + ' · ' + consulta.pacote;
    el('contextoProposta').hidden = false;
    el('usarPreco').onclick = () => voltar(true);
    document.querySelectorAll('#contextoProposta button, #acoesProposta .btn-secondary')
      .forEach(botao => { botao.onclick = () => voltar(false); });
    window.addEventListener('pageshow', evento => {
      if (evento.persisted && !ler(id)) {
        consulta = null;
        el('contextoProposta').hidden = true;
        el('acoesProposta').hidden = true;
      }
    });
  }

  function selecionar(valor, limite) {
    if (!consulta) return;
    preco = Number(valor);
    minimo = Number(limite);
    el('acoesProposta').hidden = false;
    el('usarPreco').hidden = !(preco > 0);
    el('usarPreco').textContent = 'Usar ' + moeda(preco) + ' no ' + consulta.pacote;
  }

  return { iniciarFormulario, iniciarPrecificador, selecionar };
})();
