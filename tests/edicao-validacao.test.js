const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ler = nome => fs.readFileSync(path.join(__dirname,'..',nome),'utf8');
const html = ler('editar-evento.html');
const window = {};
vm.runInNewContext(ler('edicao-validacao.js'), {window});
const {pendencias, conferirImpacto} = window.EdicaoValidacao;
const dados = {dataEvento:'2027-09-18',horaInicio:'20:00',duracao:'120',nomeEvento:'Teste',
  tipoEvento:'Festa',idContratante:'A',idEndereco:'B',valorTotal:1200,idVendedor:'V'};

test('conversão de reserva futura orienta pelo primeiro campo em falta, inclusive a duração',()=>{
  const faltantes = pendencias({...dados,duracao:'',valorTotal:0,idContratante:'',idEndereco:'',idVendedor:''},true);
  assert.equal(faltantes.map(p=>p.id).join(','),'duracao,nomeContratante,nomeLocal,valorTotal,idVendedor');
  assert.equal(pendencias(dados,true).length,0);
  assert.equal(pendencias({...dados,dataFim:'2027-09-17'},true)[0].id,'dataFim');
  assert.equal(pendencias({...dados,comissaoTipo:'Fixo',comissaoValor:null},false)[0].id,'comissaoValor');
});

test('validação financeira recusa respostas incompletas e excesso de comissão',()=>{
  for(const resposta of [null,{}, {sucesso:false}, {sucesso:true}, {sucesso:true,impactoFinanceiro:{risco:'EXCESSO_GERADO'}}]) {
    assert.throws(()=>conferirImpacto(resposta));
  }
  const ok = {sucesso:true,impactoFinanceiro:{risco:'OK'}};
  assert.equal(conferirImpacto(ok),ok);
});

test('confirmar libera a tela depois de falhas, sem enviar alteração quando a validação falha',async()=>{
  for(const erro of ['rede','excesso','incompleto','salvar','sucesso']){
    let bloqueado=false, carregando=false, envios=0, avisos=0;
    const contexto = vm.createContext({
      FaNav:{limparAlteracoes(){}},
      EdicaoValidacao:{...window.EdicaoValidacao, falha(){avisos++}},eventoOriginal:{id:'TST'},registroEhEvento:()=>true,
      document:{getElementById:()=>({disabled:bloqueado,classList:{remove(){}}})},
      fecharModal(){}, coletarDadosFormulario:()=>({...dados}),validarCamposEdicao_:()=>true,
      mostrarLoadingGlobal(){carregando=true},esconderLoadingGlobal(){carregando=false},
      travarAcoes(v){bloqueado=v},dataPassadaAlteradaEdicao_:()=>false,
      Auth:{apiCall:async acao=>{
        if(acao==='salvarEdicaoEvento'){envios++;return {sucesso:erro!=='salvar'}}
        if(erro==='rede')throw new Error('Falha de conexão');
        if(erro==='incompleto')return null;
        return {sucesso:true,impactoFinanceiro:{risco:erro==='excesso'?'EXCESSO_GERADO':'OK'}};
      }}
    });
    for(const [inicio,fim] of [['async function validarImpactoFinanceiroAntesSalvar','// Resto das funções'],['async function confirmarEdicao','function abrirModal()']]){
      vm.runInContext(html.slice(html.indexOf(inicio),html.indexOf(fim,html.indexOf(inicio))),contexto);
    }
    await Promise.all([contexto.confirmarEdicao(),contexto.confirmarEdicao()]);
    assert.equal(bloqueado,false);
    assert.equal(carregando,false);
    assert.equal(envios,['sucesso','salvar'].includes(erro)?1:0);
    assert.equal(avisos,erro==='sucesso'?0:1);
  }
});

test('ao abrir reserva, a comissão começa como Padrão mesmo com N/A no registro',()=>{
  const linha = html.split('\n').find(l=>l.includes("setValueSafe('comissaoTipo',"));
  const valores = [];
  const setValueSafe = (id, valor) => valores.push(valor);
  for (const tipoRegistroAtual of ['Reserva','Evento']) {
    const evento = {comissaoTipo:tipoRegistroAtual==='Reserva'?'N/A':'Fixo'};
    vm.runInNewContext(linha,{tipoRegistroAtual, evento, setValueSafe});
  }
  assert.deepEqual(valores,['Padrão','Fixo']);
});


test('a edição compara o nome próprio, mostra o título anterior e reconhece a alteração isolada', () => {
  const eventoOriginal = {tipoRegistro:'Evento', nomeEvento:'Festa - Ana', nomeEventoProprio:'Ana'};
  const formulario = {nomeEvento:'Ana'};
  const contexto = vm.createContext({
    eventoOriginal, registroEhEvento:()=>true, coletarDadosFormulario:()=>formulario,
    document:{getElementById:()=>null, querySelector:()=>({textContent:'Nome do Evento'})}
  });
  for (const [inicio, fim] of [
    ['function escapeHtml(str)', 'function mostrarAvisoReferencia'],
    ['function formatarValorResumoAlteracao_', 'async function validarEMostrarResumo'],
    ['function detectarAlteracoes()', 'let financeiroRevisado']
  ]) {
    vm.runInContext(html.slice(html.indexOf(inicio), html.indexOf(fim, html.indexOf(inicio))), contexto);
  }
  assert.equal(contexto.detectarAlteracoes().length, 0);
  formulario.nomeEvento = 'Ana & <Bruno>';
  const alteracoes = contexto.detectarAlteracoes();
  assert.equal(alteracoes.length, 1);
  const [titulo] = alteracoes;
  assert.equal(titulo.idCampo, 'nomeEvento');
  assert.equal(titulo.valorAntigo, 'Ana');
  assert.equal(titulo.valorNovo, formulario.nomeEvento);
  assert.equal(contexto.formatarValorResumoAlteracao_(titulo.idCampo, titulo.valorNovo), 'Ana &amp; &lt;Bruno&gt;');
  eventoOriginal.nomeEventoProprio = '';
  formulario.nomeEvento = '';
  assert.equal(contexto.detectarAlteracoes().length, 0);
  formulario.nomeEvento = 'Novo título';
  const [alteracao] = contexto.detectarAlteracoes();
  assert.equal(alteracao.valorAntigoRaw, 'Festa - Ana');
  assert.equal(alteracao.valorNovo, 'Novo título');
});

test('o preenchimento após a busca mantém a comissão fixa e percentual bloqueada', () => {
  const campos = {};
  for (const id of ['comissaoValor', 'comissaoTipo', 'valorTotal', 'idVendedor', 'valorBV', 'idBV', 'temNF', 'campoValorComissao']) {
    campos[id] = {dataset: {}, style: {}, classList: {add() {}, remove() {}, toggle(_, ativo) { campos[id].bloqueado = ativo; }}};
  }
  const contexto = vm.createContext({
    perfilUsuario: 'Proprietário', permissaoFinanceira: {permitido: false},
    eventoOriginal: {}, EventoFinanceiro: {atualizar() {}},
    document: {getElementById: id => campos[id], createElement: () => ({})}
  });
  vm.runInContext(html.slice(html.indexOf('function bloquearEdicaoFinanceira('),
    html.indexOf('async function aplicarPermissaoFinanceiraEdicao()')), contexto);
  for (const tipo of ['Percentual', 'Fixo']) {
    contexto.eventoOriginal.comissaoTipo = tipo;
    contexto.bloquearEdicaoFinanceira('Movimentação financeira');
    campos.comissaoTipo.value = tipo;
    campos.comissaoValor.value = '10,00';
    contexto.aplicarPermissoesComissaoEdicao();
    assert.equal(campos.campoValorComissao.style.display, 'block');
    assert.equal(campos.comissaoValor.value, '10,00');
    assert.equal(campos.comissaoValor.bloqueado, true);
    for (const id of Object.keys(campos).filter(id => id !== 'campoValorComissao')) {
      assert.equal(campos[id].disabled, true, id);
    }
    contexto.permissaoFinanceira = {permitido: true};
    contexto.resetarEstadoEdicaoFinanceiraUI();
    contexto.aplicarPermissoesComissaoEdicao();
    assert.equal(campos.comissaoValor.disabled, false);
    contexto.perfilUsuario = 'Administrador';
    contexto.aplicarPermissoesComissaoEdicao();
    assert.equal(campos.comissaoValor.disabled, true);
    contexto.perfilUsuario = 'Proprietário';
    contexto.permissaoFinanceira = {permitido: false};
  }
});

test('evento antigo permite definir título sem exigir preenchimento em outra edição', () => {
  const campo = {classList: {toggle(_, oculto) { campo.oculto = oculto; }}};
  const input = {};
  const contexto = vm.createContext({
    eventoOriginal: {nomeEvento: 'Contratante anterior', nomeEventoProprio: ''},
    modoConversaoReserva: false, atualizarIndicadoresVinculoConversao() {},
    document: {getElementById: id => ({campoNomeEventoEdicao: campo, nomeEvento: input}[id] || null),
      querySelector: () => ({textContent: ''})}
  });
  vm.runInContext(html.slice(html.indexOf('function configurarVisibilidadeCamposPorTipoEdicao_'),
    html.indexOf('function renderizarStatusTipoRegistro')), contexto);
  contexto.configurarVisibilidadeCamposPorTipoEdicao_('Evento');
  assert.equal(campo.oculto, false);
  assert.equal(input.required, false);
  assert.equal(input.placeholder, 'Contratante anterior');
  contexto.eventoOriginal.nomeEventoProprio = 'Nome próprio';
  contexto.configurarVisibilidadeCamposPorTipoEdicao_('Evento');
  assert.equal(input.required, true);
  contexto.eventoOriginal.nomeEventoProprio = '';
  contexto.configurarVisibilidadeCamposPorTipoEdicao_('Reserva');
  assert.equal(campo.oculto, true);
  contexto.modoConversaoReserva = true;
  contexto.configurarVisibilidadeCamposPorTipoEdicao_('Reserva');
  assert.equal(campo.oculto, false);
  assert.equal(input.required, true);
});
