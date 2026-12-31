// O gesto fica restrito ao aplicativo instalado. No navegador, a rolagem é nativa.
window.AgendaControles = (() => {
  function iniciar(atualizar) {
    const botoes = document.querySelectorAll('[data-atualizar-agenda]');
    const faixa = document.getElementById('agendaPuxar');
    const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    let ocupado = false;
    let inicio = null;
    let distancia = 0;

    async function sincronizar(evento) {
      if (ocupado) return;
      ocupado = true;
      botoes.forEach(b => {
        b.disabled = true;
        b.setAttribute('aria-busy','true');
      });
      try {
        await atualizar({notify:true, toastSemMudanca:true, showCheckingStatus:true, force:!!evento?.shiftKey});
      } finally {
        ocupado = false;
        botoes.forEach(b => {
          b.disabled = false;
          b.removeAttribute('aria-busy');
        });
        faixa.hidden = true;
      }
    }
    botoes.forEach(b => b.addEventListener('click', sincronizar));
    if (!instalado) return;

    document.documentElement.classList.add('agenda-standalone');
    function limpar() {
      inicio = null;
      distancia = 0;
      faixa.hidden = true;
    }
    document.addEventListener('touchstart', e => {
      if (ocupado || scrollY > 0 || e.touches.length !== 1 ||
          e.target.closest('dialog, input, select, textarea, .modal, .fa-nav, .fa-profile-menu, #filtersAdvanced')) return;
      inicio = e.touches[0];
    }, {passive:true});
    document.addEventListener('touchmove', e => {
      if (!inicio || ocupado) return;
      if (e.touches.length !== 1 || scrollY > 0) return limpar();
      const toque = e.touches[0];
      const dy = toque.clientY - inicio.clientY;
      if (dy < 0 || Math.abs(toque.clientX - inicio.clientX) > dy) return limpar();
      if (dy < 10) return;
      distancia = dy;
      faixa.hidden = false;
      faixa.style.setProperty('--progresso', Math.min(dy / 84, 1));
      faixa.textContent = dy >= 84 ? 'Solte para atualizar' : 'Puxe para atualizar';
    }, {passive:true});
    document.addEventListener('touchend', () => {
      if (!inicio) return;
      const disparar = distancia >= 84;
      limpar();
      if (disparar) sincronizar();
    }, {passive:true});
    document.addEventListener('touchcancel', limpar, {passive:true});
  }
  return {iniciar};
})();
