const RecebimentoManual = (() => {
  const campo = () => document.getElementById('data');
  const opcao = () => document.getElementById('outraDataRecebimento');
  const formato = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' });
  const hoje = () => formato.format(new Date());
  const br = iso => iso.split('-').reverse().join('/');

  function atualizarData() {
    const data = campo();
    const atual = hoje();
    data.max = atual;
    data.readOnly = !opcao().checked;
    if (data.readOnly) data.value = atual;
    const aviso = document.getElementById('avisoDataRecebimento');
    const anterior = data.value && data.value < atual;
    const outroMes = anterior && data.value.slice(0, 7) !== atual.slice(0, 7);
    aviso.dataset.alerta = String(!!outroMes || data.value > atual);
    aviso.textContent = '';
    if (data.value > atual) aviso.textContent = 'Selecione hoje ou uma data anterior.';
    if (anterior) {
      aviso.textContent = 'Recebido em ' + br(data.value) + ' · Registro em ' + br(atual);
      if (outroMes) aviso.textContent += ' · Entrada de ' + br(data.value.slice(0, 7));
    }
  }

  function resetar() {
    if (!opcao()) return;
    opcao().checked = false;
    atualizarData();
  }

  function iniciar(atualizarResumo) {
    resetar();
    opcao().addEventListener('change', () => {
      atualizarData();
      if (opcao().checked) campo().focus();
      atualizarResumo();
    });
    campo().addEventListener('change', () => {
      atualizarData();
      atualizarResumo();
    });
    campo().addEventListener('focus', atualizarData);
  }

  function iguais(recebimentos, valor) {
    return recebimentos.filter(item => item.ddata === campo()?.value &&
      Number(item.valor) === valor && Number(item.saldoDisponivel ?? item.valor) > 0);
  }

  function confirmarDuplicidade(ids, valor, data) {
    return confirm('Possível duplicidade\n\nJá existe recebimento de ' + CentralResumo.moeda(valor) +
      ' em ' + br(data) + ' neste evento.\n' + ids.join(', ') +
      '\n\nConfirma que é um pagamento diferente e deseja registrar outra entrada?');
  }

  function revisar(recebimentos, valor) {
    atualizarData();
    const data = campo().value;
    const atual = campo().max;
    if (!data || data > atual || !campo().checkValidity()) {
      alert('Informe uma data válida, até ' + br(atual) + '.');
      return null;
    }
    const ids = iguais(recebimentos, valor).map(item => String(item.id)).sort();
    const anterior = data < atual;
    if (anterior) {
      const periodo = data.slice(0, 7) !== atual.slice(0, 7)
        ? '\nA entrada será contabilizada em ' + br(data.slice(0, 7)) + '.' : '';
      if (!confirm('Confirmar recebimento de ' + CentralResumo.moeda(valor) +
        '\n\nRecebido em ' + br(data) + '\nRegistro em ' + br(atual) + periodo +
        '\n\nConfirma a data do pagamento?')) return null;
    }
    if (ids.length && !confirmarDuplicidade(ids, valor, data)) return null;
    return {
      dataRecebimento: data,
      dataConfirmada: anterior ? data : '',
      duplicidadesConfirmadas: JSON.stringify(ids)
    };
  }

  return { iniciar, resetar, iguais, revisar, confirmarDuplicidade };
})();
