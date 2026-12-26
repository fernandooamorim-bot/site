// A configuração aceita minutos e durações como 2h ou 1h30.
window.DuracoesAgenda = (() => {
  function minutos(valor) {
    const texto = String(valor ?? '').trim().toLowerCase();
    if (/^\d+$/.test(texto)) return Number(texto);
    const horas = texto.match(/^(\d+)\s*h(?:\s*(\d{1,2})(?:\s*min)?)?$/);
    if (!horas || Number(horas[2] || 0) >= 60) return 0;
    return Number(horas[1]) * 60 + Number(horas[2] || 0);
  }

  function opcoes(lista) {
    const valores = (Array.isArray(lista) ? lista : []).map(minutos)
      .filter(valor => Number.isSafeInteger(valor) && valor > 0);
    return valores.length ? [...new Set(valores)] : [120];
  }

  return { minutos, opcoes };
})();
