// Datas civis locais para evitar que a virada de fuso desloque um evento.
window.AgendaCalendario = (() => {
  const chave = data => [data.getFullYear(), data.getMonth() + 1, data.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
  const dataLocal = dia => new Date(dia + 'T12:00:00');
  const dataExtensa = new Intl.DateTimeFormat('pt-BR', {dateStyle:'full'});
  const mesExtenso = new Intl.DateTimeFormat('pt-BR', {month:'long', year:'numeric'});

  function incluiDia(evento, dia, parse) {
    const inicio = parse(evento.data);
    if (!inicio) return false;
    const fim = parse(evento.dataFim) || inicio;
    return chave(inicio) <= dia && chave(fim) >= dia;
  }

  function limites(perfil, hoje) {
    const min = perfil === 'musico' || perfil === 'producao' ? chave(hoje) : '1900-01-01';
    const fim = new Date(hoje);
    fim.setMonth(fim.getMonth() + 1);
    return {min, max:perfil === 'musico' ? chave(fim) : '2100-12-31'};
  }

  function iniciar({eventos, perfil, parse, diaAtual, escolher}) {
    const dialogo = document.getElementById('agendaCalendario');
    const grade = document.getElementById('agendaDias');
    const titulo = document.getElementById('agendaMes');
    const anterior = document.getElementById('agendaMesAnterior');
    const proximo = document.getElementById('agendaMesProximo');
    let mes;
    let intervalo;
    let registros;

    function selecionar(dia) {
      if (dia < intervalo.min || dia > intervalo.max) return;
      dialogo.close();
      escolher(dia);
    }

    function mostrar() {
      grade.replaceChildren();
      titulo.textContent = mesExtenso.format(mes);
      const ano = mes.getFullYear();
      const numero = mes.getMonth();
      const ultimo = new Date(ano, numero + 1, 0, 12);
      anterior.disabled = chave(mes) <= intervalo.min;
      proximo.disabled = chave(ultimo) >= intervalo.max;
      for (let n = 1; n <= ultimo.getDate(); n++) {
        const data = new Date(ano, numero, n, 12);
        const dia = chave(data);
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.textContent = n;
        if (n === 1) botao.style.gridColumnStart = mes.getDay() + 1;
        botao.disabled = dia < intervalo.min || dia > intervalo.max;
        const qtd = botao.disabled ? 0 : registros.filter(e => incluiDia(e, dia, parse)).length;
        const descricao = qtd ? ' · ' + qtd + (qtd === 1 ? ' registro' : ' registros') : '';
        botao.setAttribute('aria-label', dataExtensa.format(data) + descricao);
        if (qtd) botao.classList.add('tem-registros');
        if (dia === chave(new Date())) botao.setAttribute('aria-current','date');
        if (dia === diaAtual()) botao.classList.add('selecionado');
        botao.onclick = () => selecionar(dia);
        grade.append(botao);
      }
    }

    function mudarMes(delta) {
      mes.setMonth(mes.getMonth() + delta);
      mostrar();
    }
    anterior.onclick = () => mudarMes(-1);
    proximo.onclick = () => mudarMes(1);
    document.getElementById('agendaCalendarioHoje').onclick = () => selecionar(chave(new Date()));
    document.getElementById('agendaCalendarioFechar').onclick = () => dialogo.close();
    dialogo.addEventListener('click', e => {
      if (e.target === dialogo) dialogo.close();
    });
    document.getElementById('abrirCalendarioAgenda').onclick = () => {
      const hoje = new Date();
      intervalo = limites(perfil(), hoje);
      const data = diaAtual() ? dataLocal(diaAtual()) : hoje;
      mes = new Date(data.getFullYear(), data.getMonth(), 1, 12);
      registros = eventos().filter(e => String(e.statusGeral || '').toUpperCase() !== 'CANCELADO');
      mostrar();
      dialogo.showModal();
      grade.querySelector('.selecionado, [aria-current="date"]')?.focus();
    };
  }

  return {iniciar, incluiDia, chave, limites};
})();
