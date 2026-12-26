window.EdicaoValidacao = (() => {
  function pendencias(dados, conversao) {
    const faltantes = [];
    const pedir = (id, mensagem) => faltantes.push({id, mensagem});
    if (conversao && !String(dados.nomeEvento || '').trim()) pedir('nomeEvento','Informe o nome do evento.');
    if (!dados.dataEvento) pedir('dataEvento','Informe a data.');
    if (dados.dataFim && dados.dataFim < dados.dataEvento) pedir('dataFim','A data final deve ser igual ou posterior à inicial.');
    if (!dados.horaInicio) pedir('horaInicio','Informe o horário de início.');
    if (!(Number(dados.duracao) > 0)) pedir('duracao','Selecione a duração.');
    if (conversao) {
      if (!dados.tipoEvento) pedir('tipoEvento','Selecione o tipo de evento.');
      if (!dados.idContratante) pedir('nomeContratante','Informe e regularize o contratante.');
      if (!dados.idEndereco) pedir('nomeLocal','Informe e regularize o local.');
      if (!(Number(dados.valorTotal) > 0)) pedir('valorTotal','Informe o valor total maior que zero.');
      if (!dados.idVendedor) pedir('idVendedor','Selecione o vendedor.');
    }
    if (['Percentual','Fixo'].includes(dados.comissaoTipo) && dados.comissaoValor === null) {
      pedir('comissaoValor','Informe o valor ou percentual da comissão.');
    }
    return faltantes;
  }

  function limpar() {
    document.querySelectorAll('[data-erro-edicao]').forEach(campo => {
      campo.removeAttribute('data-erro-edicao');
      campo.removeAttribute('aria-invalid');
      campo.removeAttribute('aria-describedby');
    });
    document.querySelectorAll('.erro-campo-edicao').forEach(el => el.remove());
    document.getElementById('pendenciasEdicao').replaceChildren();
  }

  function resolver(id) {
    const campo = document.getElementById(id);
    if (!campo?.hasAttribute('data-erro-edicao')) return;
    campo.removeAttribute('data-erro-edicao');
    campo.removeAttribute('aria-invalid');
    campo.removeAttribute('aria-describedby');
    document.getElementById('erro-' + id)?.remove();
    const resumo = document.getElementById('pendenciasEdicao');
    resumo.querySelector('[data-campo="' + id + '"]')?.remove();
    if (!resumo.querySelector('button')) resumo.replaceChildren();
  }

  function exibir(faltantes) {
    limpar();
    if (!faltantes.length) return true;
    const resumo = document.getElementById('pendenciasEdicao');
    const titulo = document.createElement('strong');
    titulo.textContent = 'Confira os campos antes de continuar';
    resumo.append(titulo);
    const focar = campo => {
      campo.focus({preventScroll:true});
      campo.scrollIntoView({block:'center',behavior:'instant'});
    };
    for (const {id, mensagem} of faltantes) {
      const campo = document.getElementById(id);
      const aviso = document.createElement('span');
      aviso.className = 'erro-campo-edicao';
      aviso.id = 'erro-' + id;
      aviso.textContent = mensagem;
      campo.setAttribute('data-erro-edicao','');
      campo.setAttribute('aria-invalid','true');
      campo.setAttribute('aria-describedby',aviso.id);
      campo.after(aviso);
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.textContent = mensagem;
      botao.onclick = () => focar(campo);
      resumo.append(botao);
      botao.dataset.campo = id;
      if (!['nomeContratante','nomeLocal'].includes(id)) {
        campo.addEventListener('change', () => {
          if (!aviso.isConnected || !campo.value) return;
          if (id === 'duracao' && !(Number(campo.value) > 0)) return;
          if (id === 'valorTotal' && !(parseNumeroFinanceiroEdicao_(campo.value, {allowZero:false,decimals:2}) > 0)) return;
          if (id === 'dataFim' && campo.value < document.getElementById('dataEvento').value) return;
          resolver(id);
        }, {once:true});
      }
    }
    focar(document.getElementById(faltantes[0].id));
    return false;
  }

  function conferirImpacto(resultado) {
    if (!resultado?.sucesso || !resultado.impactoFinanceiro) {
      throw new Error(resultado?.mensagem || 'Não foi possível validar o impacto financeiro. Tente novamente.');
    }
    if (resultado.impactoFinanceiro.risco === 'EXCESSO_GERADO') {
      throw new Error('A comissão já gerada é maior que a nova comissão calculada. Confira os valores.');
    }
    return resultado;
  }

  return { pendencias, exibir, limpar, resolver, conferirImpacto };
})();
