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
      EdicaoValidacao:window.EdicaoValidacao,eventoOriginal:{id:'TST'},registroEhEvento:()=>true,
      document:{getElementById:()=>({disabled:bloqueado,classList:{remove(){}}})},
      fecharModal(){}, coletarDadosFormulario:()=>({...dados}),validarCamposEdicao_:()=>true,
      mostrarLoadingGlobal(){carregando=true},esconderLoadingGlobal(){carregando=false},
      travarAcoes(v){bloqueado=v},mostrarAlerta(){avisos++},dataPassadaAlteradaEdicao_:()=>false,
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
