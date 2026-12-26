const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const window = {addEventListener(){}};
const contexto = vm.createContext({window});
for (const f of ['historico-financeiro','saidas-mensais','bv-pagamento','fiscalizacao-consulta']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),contexto);
}

test('o gráfico respeita o mês do evento e as quatro categorias sem alterar a série',()=>{
  const dados=[{mes:1,valor:360,comissaoPaga:40,bvPago:50,folhaPago:250,nfPago:20},
    {mes:2,valor:170,comissaoPaga:20,bvPago:100,folhaPago:40,nfPago:10}];
  const original=JSON.stringify(dados);
  for(const [campo,total] of Object.entries({valor:530,comissaoPaga:60,bvPago:150,folhaPago:290,nfPago:30})){
    assert.equal(window.SaidasMensais.serie(dados,campo,0).total,total);
    assert.equal(window.SaidasMensais.serie(dados,campo,2).total,dados[1][campo]);
  }
  assert.equal(JSON.stringify(dados),original);
});
test('o histórico preserva identificação ausente, soma em centavos e escapa os títulos',()=>{
  const h=window.HistoricoFinanceiro;
  const item={categoria:'bv',chave:'ID:1',pessoa:'João',valor:0.1,evento:'<teste>',data:'2026-01-01',dataEvento:'2027-02-03'};
  const itens=[item,{...item,valor:0.2},{...item,chave:'',pessoa:'',valor:10}];
  assert.equal(h.agruparBV(itens)[1].total,0.3);
  assert.equal(h.agruparBV(itens)[0].nome,'Destinatário não identificado');
  assert.equal(h.filtrar(itens,'evento','02','bv','joao').length,2);
  assert.equal(h.filtrar(itens,'movimento','02','bv','joao').length,0);
  assert.match(h.movimento(item),/&lt;teste&gt;/);
});
test('os filtros de recebimentos, comissão, e a tabela preservam o bloqueio do BV',()=>{
  const f=window.FiscalizacaoConsulta;
  const ev={status:'ok',bv:{valor:100,pendente:true,situacao:'AGUARDANDO_RECEBIMENTO'},totalRecebido:100,
    comissao:{status:'PARCIAL',existe:true}};
  assert.equal(f.filtrar('OK',ev,[],[],0),false);
  assert.equal(f.filtrar('COMISSAO_PENDENTE',ev,[],[],0),true);
  assert.equal(f.filtrar('SEM_RECEBIMENTO',ev,[],[],0),false);
  assert.equal(f.filtrar('SEM_RECEBIMENTO',ev,['EVENTO_OCORREU_SEM_RECEBIMENTO'],[],1),true);
  const tabela = f.tabela([ev],String,String,new Intl.NumberFormat('pt-BR'),()=>'', 'TODOS', () => ({}));
  assert.match(tabela,/BV · Não pagar/);
  assert.doesNotMatch(tabela,/Parcialmente gerada|>Alerta</);
});

test('o atalho de folha seleciona o evento e o formulário apenas para o proprietário autorizado',async()=>{
  const html=fs.readFileSync(path.join(__dirname,'../central-financeira.html'),'utf8');
  const inicio=html.indexOf('async function abrirAcaoFiscal_(');
  const fim=html.indexOf('function abrirSaidasEventoFinanceiro_(',inicio);
  const campo={value:''};
  const chamadas=[];
  let dono=false;
  const tela=vm.createContext({
    fiscalEventosCache:[{idEvento:'E',acoes:{podeRegistrarFolha:true}}],
    mode:'fiscalizacao',eventoSelecionado:null,ehProprietario_:()=>dono,
    ativarModoCentral_:modo=>{tela.mode=modo;},
    selecionarEventoPorIdNoModo_:async id=>{tela.eventoSelecionado=id;return true;},
    document:{getElementById:id=>id==='tipoSaida'?campo:null},
    trocarTipoSaida_:el=>chamadas.push(el.value)
  });
  vm.runInContext(html.slice(inicio,fim),tela);
  await tela.abrirAcaoFiscal_('E','folha');
  assert.equal(chamadas.length,0);
  dono=true;
  await tela.abrirAcaoFiscal_('E','folha');
  assert.deepEqual(chamadas,['FOLHA_EVENTO']);
  assert.equal(tela.mode,'obrigacao');
  assert.equal(tela.eventoSelecionado,'E');
});


test('comissões de rotina aparecem só na consulta própria e preservam divergências e avisos de BV', () => {
  const html = fs.readFileSync(path.join(__dirname,'../central-financeira.html'),'utf8');
  const elementos = new Map();
  const elemento = id => {
    if (!elementos.has(id)) elementos.set(id, {style:{},value:'',querySelectorAll:()=>[]});
    return elementos.get(id);
  };
  const tela = vm.createContext({
    window, BVPagamento:window.BVPagamento, FiscalizacaoConsulta:window.FiscalizacaoConsulta,
    document:{getElementById:elemento,querySelectorAll:()=>[],addEventListener(){}}
  });
  for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script,tela);
  const base = {dataEvento:'2027-01-01',status:'ok',nomeContratante:'Pessoa de teste',tipoEvento:'Festa'};
  const comissao = status => ({existe:true,status});
  tela.eventos = [
    {...base,idEvento:'A',nomeEvento:'Evento A',comissao:comissao('PENDENTE'),alertas:['COMISSAO_PENDENTE']},
    {...base,idEvento:'B',nomeEvento:'Evento B',comissao:comissao('PARCIAL')},
    {...base,idEvento:'C',nomeEvento:'Evento C',comissao:comissao('ERRO')},
    {...base,idEvento:'D',nomeEvento:'Evento D',comissao:comissao('PENDENTE'),alertas:['FOLHA_NAO_REGISTRADA']},
    {...base,idEvento:'E',nomeEvento:'Evento E',comissao:comissao('PARCIAL'),totalRecebido:100,
      bv:{valor:100,pendente:true,situacao:'AGUARDANDO_RECEBIMENTO'},acoes:{podePagarBV:true}},
    {...base,idEvento:'F',nomeEvento:'Evento F',comissao:comissao('QUITADO')}
  ];
  vm.runInContext(`
    perfilAtualNorm = 'proprietario';
    fiscalEventosCache = eventos;
    fiscalDivergenciasAuditoriaMap.set('F',['STATUS_COMISSAO_DIVERGENTE']);
  `,tela);
  tela.atualizarBadgeFiscalizacao_(tela.eventos);
  assert.equal(elemento('badgeFiscalizacao').textContent,'3');
  const filtrar = tipo => {
    elemento('filtroFiscalTipo').value = tipo;
    tela.aplicarFiltrosFiscalizacao_();
    return elemento('listaFiscalizacao').innerHTML;
  };
  const todos = filtrar('TODOS');
  assert.doesNotMatch(todos,/Comissão · Pendente|Parcialmente gerada|Pessoa de teste|fiscal-id/);
  assert.match(todos,/Comissão · Divergência/);
  assert.match(todos,/Folha de custos não registrada/);
  assert.match(todos,/BV aguardando entrada · Não pagar/);
  assert.doesNotMatch(todos,/Processar BV/);
  assert.match(filtrar('OK'),/Evento A[\s\S]*Evento B/);
  assert.doesNotMatch(filtrar('COM_ALERTA'),/Evento A|Evento B/);
  assert.match(filtrar('COMISSAO_PENDENTE'),/Comissão · Parcialmente gerada/);
  assert.match(filtrar('COMISSAO_PENDENTE'),/Comissão · Pendente/);
  assert.match(filtrar('COMISSAO_PROBLEMA'),/Evento C[\s\S]*Evento F/);
  assert.match(filtrar('COM_DIVERGENCIA'),/Evento C[\s\S]*Evento F/);
  elemento('filtroFiscalBusca').value = 'Pessoa de teste';
  assert.match(filtrar('TODOS'),/Evento A/);
});

test('identifica colisões de título e data pelo contratante ou pelo ID', () => {
  const ev = {nomeEvento:'Festa',dataEvento:'2027-01-01',nomeContratante:'Primeiro',idEvento:'E1'};
  const outro = {...ev,idEvento:'E2',nomeContratante:'Segundo'};
  const f = window.FiscalizacaoConsulta;
  assert.equal(f.identificadores([ev,{...outro,dataEvento:'2027-01-02'}],String).size,0);
  assert.equal(f.identificadores([ev,outro],String).get('E2'),'Segundo');
  assert.equal(f.identificadores([ev,{...outro,nomeContratante:'Primeiro'}],String).get('E2'),'E2');
});
