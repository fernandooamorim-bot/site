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
      if (!dados.idContratante) pedir('nomeContratante','Selecione ou cadastre o contratante.');
      if (!dados.idEndereco) pedir('nomeLocal','Selecione ou cadastre o local.');
      if (!(Number(dados.valorTotal) > 0)) pedir('valorTotal','Informe o valor total maior que zero.');
      if (!dados.idVendedor) pedir('idVendedor','Selecione o vendedor.');
    }
    if (['Percentual','Fixo'].includes(dados.comissaoTipo) && dados.comissaoValor === null) {
      pedir('comissaoValor','Informe o valor ou percentual da comissão.');
    }
    return faltantes;
  }

  let acompanhar;

  function limpar() {
    acompanhar?.abort();
    acompanhar = null;
    document.querySelectorAll('[data-erro-edicao]').forEach(campo => resolver(campo.id));
    document.getElementById('erroSalvamento').replaceChildren();
  }

  function atualizarResumo() {
    const resumo = document.getElementById('pendenciasEdicao');
    const quantidade = resumo.querySelectorAll('button').length;
    if (!quantidade) {
      resumo.replaceChildren();
      acompanhar?.abort();
      return;
    }
    resumo.querySelector('strong').textContent = quantidade === 1
      ? '1 campo precisa de atenção'
      : quantidade + ' campos precisam de atenção';
  }

  function resolver(id) {
    const campo = document.getElementById(id);
    if (!campo?.hasAttribute('data-erro-edicao')) return;
    const descricao = campo.dataset.erroEdicao;
    campo.removeAttribute('data-erro-edicao');
    campo.removeAttribute('aria-invalid');
    if (descricao) campo.setAttribute('aria-describedby', descricao);
    else campo.removeAttribute('aria-describedby');
    document.getElementById('erro-' + id)?.remove();
    document.querySelector('#pendenciasEdicao [data-campo="' + id + '"]')?.remove();
    atualizarResumo();
  }

  function focar(campo) {
    campo.focus({preventScroll:true});
    const viewport = window.visualViewport;
    const posicionar = () => {
      const aviso = document.getElementById('erro-' + campo.id);
      if (!aviso || document.activeElement !== campo) return;
      const centro = (campo.getBoundingClientRect().top + aviso.getBoundingClientRect().bottom) / 2;
      const alvo = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight) / 2;
      window.scrollBy({top:centro - alvo, behavior:'instant'});
    };
    posicionar();
    // O teclado virtual pode reduzir a área visível depois do foco.
    if (viewport) {
      viewport.addEventListener('resize', posicionar, {signal:acompanhar.signal});
      campo.addEventListener('blur', () => viewport.removeEventListener('resize', posicionar), {once:true});
    }
  }

  function exibir(faltantes, coletar) {
    limpar();
    if (!faltantes.length) return true;
    const resumo = document.getElementById('pendenciasEdicao');
    resumo.append(document.createElement('strong'));
    acompanhar = new AbortController();
    for (const {id, mensagem} of faltantes) {
      const campo = document.getElementById(id);
      const aviso = document.createElement('span');
      aviso.className = 'erro-campo-edicao';
      aviso.id = 'erro-' + id;
      aviso.textContent = mensagem;
      const descricao = campo.getAttribute('aria-describedby') || '';
      campo.dataset.erroEdicao = descricao;
      campo.setAttribute('aria-invalid','true');
      campo.setAttribute('aria-describedby', [descricao, aviso.id].filter(Boolean).join(' '));
      const grupo = campo.closest('.hybrid-field') || campo;
      grupo.after(aviso);
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.textContent = mensagem;
      botao.onclick = () => focar(campo);
      botao.dataset.campo = id;
      resumo.append(botao);
    }
    atualizarResumo();
    const revisar = () => {
      const atuais = new Set(coletar().map(item => item.id));
      for (const botao of resumo.querySelectorAll('button')) {
        if (!atuais.has(botao.dataset.campo)) resolver(botao.dataset.campo);
      }
    };
    const formulario = resumo.closest('form, #formEdicao');
    for (const evento of ['input','change']) {
      formulario.addEventListener(evento, revisar, {signal:acompanhar.signal});
    }
    focar(document.getElementById(faltantes[0].id));
    return false;
  }

  function falha(motivo, acao = 'salvar') {
    limpar();
    const aviso = document.getElementById('erroSalvamento');
    const titulo = document.createElement('strong');
    titulo.textContent = 'Não foi possível ' + acao + '. Seus dados continuam preenchidos.';
    const detalhe = motivo && !/failed to fetch|network error|load failed|timeout/i.test(motivo)
      ? motivo
      : 'Confira a conexão e tente novamente.';
    aviso.replaceChildren(titulo, detalhe);
    aviso.scrollIntoView({block:'center', behavior:'instant'});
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

  function validarVinculosAlterados(dados, original, faltantes) {
    // Registros antigos podem conservar o texto original sem vínculo.
    for (const [campo, id, rotulo] of [
      ['nomeContratante', 'idContratante', 'contratante'],
      ['nomeLocal', 'idEndereco', 'local']
    ]) {
      const nome = String(dados[campo] || '').trim();
      if (nome && !dados[id] && nome !== String(original[campo + 'Atual'] || '').trim()) {
        faltantes.push({id:campo, mensagem:'Selecione ou cadastre o ' + rotulo + '.'});
      }
    }
  }

  return { pendencias, validarVinculosAlterados, exibir, limpar, resolver, falha, conferirImpacto };
})();
