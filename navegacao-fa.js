// Navegação por aba. Somente páginas internas reconhecidas podem ser origens de retorno.
window.FaNav = (() => {
  const pagina = caminho => (caminho.split('/').pop() || 'index').replace(/\.html$/i, '');
  const atual = pagina(location.pathname);
  const menu = './?menu=1';
  const rotas = {
    index:'Menu', agenda:'Agenda', 'cadastro-evento':'Novo evento', 'editar-evento':'Edição',
    'central-financeira':'Financeiro', 'historico-financeiro':'Histórico', 'dashboard-gestao':'Dashboard',
    'dashboard-v2':'Dashboard 2.0', 'folha-custos':'Folha de Custos', 'form-orcamento':'Propostas',
    'precificador-show':'Precificador', GerarAgenda:'Resumo semanal', contratos:'Contratos',
    configuracoes:'Configurações', 'config-acl':'Usuários', 'config-gerais':'Configurações gerais',
    'config-notificacoes':'Notificações', comunicados:'Comunicados', 'atividade-sistema':'Atividade',
    'painel-financeiro':'Painel financeiro'
  };
  const subModulo = ['config-acl','config-gerais','config-notificacoes','comunicados','atividade-sistema'].includes(atual);
  const perfil = () => String(window.Auth?.perfilCanonico(localStorage.getItem('auth_perfil')) || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const usuario = () => localStorage.getItem('auth_email') || '';
  const chave = 'fa.nav.origem';
  const estado = () => history.state?.faNavegacao;
  const permitido = (nivel, papel) => nivel === 'todos' || papel === 'proprietario' ||
    (nivel === 'gestor' && papel === 'administrador') || (nivel === 'folha' && papel === 'producao');

  function registrar(dados) {
    try {
      history.replaceState({...history.state, faNavegacao:{...estado(), ...dados}}, '');
    } catch (_) { /* A navegação direta continua disponível. */ }
  }

  function origem() {
    const anterior = estado()?.origem;
    if (anterior && anterior.usuario === usuario() && anterior.perfil === perfil()) return anterior;
    return null;
  }

  function iniciarOrigem() {
    try {
      const entrada = JSON.parse(sessionStorage.getItem(chave) || 'null');
      sessionStorage.removeItem(chave);
      const ref = document.referrer && new URL(document.referrer);
      const navegacao = performance.getEntriesByType('navigation')[0]?.type;
      if (navegacao === 'navigate' && ref?.origin === location.origin && entrada &&
          entrada.pagina === pagina(ref.pathname) && entrada.pagina !== atual &&
          rotas[entrada.pagina] && entrada.usuario === usuario() && entrada.perfil === perfil() &&
          Date.now() - entrada.tempo < 30000) {
        registrar({origem:entrada});
      }
    } catch (_) { /* Sem origem válida, usar a página pai. */ }
    window.addEventListener('pagehide', () => {
      try {
        sessionStorage.setItem(chave, JSON.stringify({pagina:atual, usuario:usuario(), perfil:perfil(), tempo:Date.now()}));
      } catch (_) {}
    });
  }

  function contexto(ler, restaurar) {
    const salvar = () => registrar({contexto:ler(), usuario:usuario(), perfil:perfil()});
    window.addEventListener('pagehide', salvar);
    const voltar = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
    const dados = estado();
    if (voltar && dados?.usuario === usuario() && dados.perfil === perfil() && dados.contexto) {
      restaurar(dados.contexto);
    }
  }

  let alterado = false;
  function temAlteracoes() {
    if (atual === 'central-financeira') return Boolean(window.possuiDadosNaoProcessadosNoModoAtual_?.());
    if (atual === 'editar-evento') return alterado && !document.getElementById('formEdicao')?.classList.contains('hidden') &&
      document.getElementById('successCard')?.classList.contains('hidden');
    return alterado;
  }
  function confirmarSaida() {
    return !temAlteracoes() || confirm('Há alterações ainda não salvas. Deseja sair desta página?');
  }
  function voltar() {
    if (atual === 'configuracoes' && !document.getElementById('cadastrosPanel')?.classList.contains('hidden')) {
      if (confirmarSaida()) { window.voltarParaModulos(); alterado = false; }
      return;
    }
    if (atual === 'editar-evento' && !document.getElementById('formEdicao')?.classList.contains('hidden') &&
        !new URLSearchParams(location.search).has('id') && origem()?.pagina !== 'agenda') {
      window.voltarParaBusca();
      return;
    }
    if (!confirmarSaida()) return;
    if (origem() && history.length > 1) history.back();
    else location.assign(subModulo ? './configuracoes.html' : menu);
  }
  function ir(destino) {
    if (confirmarSaida()) location.assign(destino);
  }

  function botao(texto, icone, acao, nivel = 'todos', id = '') {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'fa-nav-item';
    if (id) el.id = id;
    el.dataset.nivel = nivel;
    const simbolo = document.createElement('i');
    simbolo.dataset.lucide = icone;
    simbolo.setAttribute('aria-hidden','true');
    const rotulo = document.createElement('span');
    rotulo.textContent = texto;
    el.append(simbolo, rotulo);
    if (acao) el.addEventListener('click', acao);
    return el;
  }
  const link = (nome, icone, destino, nivel) => botao(nome, icone, () => ir(destino), nivel);
  const agenda = () => link('Agenda','calendar-days','./agenda.html');
  const historico = () => {
    const el = link('Histórico','history','./historico-financeiro.html','proprietario');
    el.id = 'navHistoricoFinanceiro';
    return el;
  };
  const financeiro = () => link('Financeiro','wallet','./central-financeira.html','gestor');
  const fiscalizar = () => link('Fiscalização','shield-check','./central-financeira.html?mode=fiscalizacao','gestor');
  const propostas = () => link('Propostas','file-text','./form-orcamento.html','gestor');
  const precificar = () => link('Precificar','calculator','./precificador-show.html','gestor');
  const configuracoes = () => link('Ajustes','settings','./configuracoes.html','gestor');
  const acionar = (nome, icone, seletor, nivel) => botao(nome, icone, () => document.querySelector(seletor)?.click(), nivel);
  const buscar = seletor => botao('Buscar','search', () => {
    const campo = document.querySelector(seletor);
    campo?.scrollIntoView({block:'center'});
    campo?.focus({preventScroll:true});
  });

  function atalhos() {
    switch (atual) {
      case 'agenda': {
        const atualizar = botao('Atualizar','refresh-cw',null,'todos','btnRecarregar');
        atualizar.dataset.atualizarAgenda = '';
        atualizar.disabled = true;
        const filtros = botao('Filtros','sliders-horizontal',null,'gestor','btnToggleFilters');
        const hoje = botao('Hoje','calendar-check',() => document.querySelector('[data-filter="hoje"]').click(), 'todos', 'faHoje');
        const novo = link('Novo','plus-circle','./cadastro-evento.html','gestor');
        novo.id = 'faNovo';
        return [atualizar, hoje, filtros, novo];
      }
      case 'cadastro-evento': return [agenda(),link('Editar','pencil-line','./editar-evento.html','gestor')];
      case 'editar-evento': return [agenda(),botao('Buscar','search',() => {
        if (!document.getElementById('formEdicao').classList.contains('hidden')) window.voltarParaBusca();
        if (document.getElementById('formEdicao').classList.contains('hidden')) {
          document.querySelector('.search-field-group.active input, .search-field-group.active select')?.focus();
        }
      }), financeiro()];
      case 'central-financeira': {
        const fiscal = acionar('Fiscalização','shield-check','[data-mode="fiscalizacao"]','gestor');
        fiscal.id = 'faFiscalizacao';
        const badge = document.createElement('b');
        badge.id = 'faFiscalBadge';
        fiscal.append(badge);
        return [agenda(),historico(),fiscal];
      }
      case 'historico-financeiro': return [financeiro(),fiscalizar(),botao('Filtros','sliders-horizontal',() => {
        const filtro = document.querySelector('#pessoas:not([hidden]) .filtros, #movimentos:not([hidden]) .filtros');
        filtro?.scrollIntoView({block:'center'});
        filtro?.querySelector('select')?.focus({preventScroll:true});
      })];
      case 'dashboard-gestao': return [agenda(),historico(),fiscalizar()];
      case 'folha-custos': return [agenda(),acionar('Análise','chart-no-axes-combined','.btn-analise-custos','folha'),
        acionar('Relatórios','file-chart-column','[onclick="abrirGerarRelatorio()"]','folha')];
      case 'form-orcamento': return [agenda(),botao('Propostas','files',() => {
        const lista = document.getElementById('historyCard');
        if (lista) { lista.open = true; lista.scrollIntoView({block:'start'}); }
      },'gestor'),precificar()];
      case 'precificador-show': return [agenda(),propostas(),acionar('Calcular','calculator','#btn-calcular','gestor')];
      case 'GerarAgenda': return [agenda(),acionar('Semana','calendar-range','#btnSemanaAtual','gestor'),
        acionar('Próxima','calendar-arrow-right','#btnProximaSemana','gestor')];
      case 'contratos': return [agenda(),buscar('#busca'),acionar('Novo','file-plus-2','#btnNovo','gestor')];
      case 'painel-financeiro': return [agenda(),financeiro(),buscar('#filtroBusca')];
      case 'configuracoes': return [agenda(),acionar('Cadastros','contact-round','#btnAbrirCadastros','gestor')];
      case 'config-gerais': return [configuracoes(),buscar('#fBusca')];
      case 'atividade-sistema': return [configuracoes(),buscar('#fBusca'),acionar('Atualizar','refresh-cw','#btnAtualizar','proprietario')];
      case 'config-notificacoes': return [configuracoes(),buscar('#buscaRegras')];
      case 'comunicados': case 'config-acl': return [configuracoes(),agenda()];
      default: return [];
    }
  }

  function atualizarPerfil() {
    const papel = perfil();
    document.querySelectorAll('.fa-nav [data-nivel]').forEach(el => {
      el.hidden = !permitido(el.dataset.nivel, papel);
    });
    const config = document.querySelector('.fa-profile-menu-action:not(.danger)');
    if (config) config.hidden = !permitido('gestor', papel);
    if (atual === 'index') {
      for (const id of ['bnavNovoEvento','bnavEditarEvento','bnavFinanceiro']) {
        const el = document.getElementById(id);
        if (el) el.hidden = !permitido('gestor', papel);
      }
    }
  }

  function iniciar() {
    if (!rotas[atual]) return;
    iniciarOrigem();
    document.body.dataset.faPagina = atual;
    const topo = document.querySelector('.global-header-brand, .header .brand, .topbar .brand, .header-left[onclick], header .brand, header a, .mobile-brand');
    if (topo && atual !== 'index' && atual !== 'agenda') {
      topo.removeAttribute('onclick');
      topo.setAttribute('role','link');
      topo.tabIndex = 0;
      const destino = origem()?.pagina || (subModulo ? 'configuracoes' : 'index');
      topo.title = 'Voltar para ' + rotas[destino];
      topo.setAttribute('aria-label', topo.title);
      topo.addEventListener('click', e => { e.preventDefault(); voltar(); });
      topo.addEventListener('keydown', e => {
        if (e.key === 'Enter' && topo.tagName !== 'A') { e.preventDefault(); voltar(); }
      });
    }
    const barra = document.querySelector('.fa-nav');
    if (barra) barra.append(link('Menu','layout-grid',menu), ...atalhos());
    if (atual === 'dashboard-v2') {
      const linkMenu = document.createElement('a');
      linkMenu.href = menu;
      linkMenu.innerHTML = '<i data-lucide="layout-grid" aria-hidden="true"></i><small>Menu</small>';
      document.querySelector('.mobile-nav')?.prepend(linkMenu);
    }
    if (topo && atual !== 'index' && atual !== 'agenda' && !subModulo && origem()?.pagina !== 'index') {
      const atalho = document.createElement('a');
      atalho.href = menu;
      atalho.className = 'fa-menu-desktop';
      atalho.textContent = 'Menu';
      atalho.onclick = e => { e.preventDefault(); ir(menu); };
      topo.after(atalho);
    }
    const form = document.querySelector('#formEvento, #formEdicao, #cadastrosPanel, #formContrato, #formOrcamento, .form-grid');
    if (form) {
      const marcar = e => { if (e.isTrusted) alterado = true; };
      form.addEventListener('input', marcar);
      form.addEventListener('change', marcar);
      form.addEventListener('reset', () => { alterado = false; });
    }
    document.querySelectorAll('[data-fa-voltar]').forEach(el => el.addEventListener('click', voltar));
    atualizarPerfil();
    window.addEventListener('pageshow', atualizarPerfil);
    if (window.lucide) lucide.createIcons();
  }

  document.addEventListener('DOMContentLoaded', iniciar);
  return {contexto, voltar, ir, atualizarPerfil, permitido, limparAlteracoes:() => { alterado = false; }};
})();
