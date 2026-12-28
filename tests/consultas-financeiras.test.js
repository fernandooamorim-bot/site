const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const window = {addEventListener(){}};
const contexto = vm.createContext({window});
for (const f of ['historico-financeiro','historico-pessoa','saidas-mensais','bv-pagamento','fiscalizacao-consulta','central-resumo']) {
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

test('os atalhos abrem o evento correto e impedem a criação de uma segunda folha', async () => {
  const html = fs.readFileSync(path.join(__dirname,'../central-financeira.html'),'utf8');
  const inicio = html.indexOf('function abrirAcaoFiscal_(');
  const fim = html.indexOf('function abrirDialogoFiscal_(',inicio);
  const chamadas = [];
  let dono = false;
  const tela = vm.createContext({
    fiscalEventosCache:[{idEvento:'E/1',acoes:{podeRegistrarFolha:true,podeReceber:true}}],
    fiscalFolhasPorEvento:new Map(), mode:'fiscalizacao', ehProprietario_:()=>dono,
    window:{location:{}},
    ativarModoCentral_:modo=>{tela.mode=modo;},
    selecionarEventoPorIdNoModo_:async id=>chamadas.push([tela.mode,id]),
    document:{querySelector:()=>({click:()=>{tela.mode='obrigacao';}})}
  });
  vm.runInContext(html.slice(inicio,fim),tela);
  tela.abrirAcaoFiscal_('E/1','folha');
  assert.equal(tela.window.location.href,undefined);
  dono = true;
  tela.abrirAcaoFiscal_('E/1','folha');
  assert.equal(tela.window.location.href,'folha-custos.html?idEvento=E%2F1');
  tela.window.location.href = '';
  tela.fiscalFolhasPorEvento.set('E/1',[{id:'F1'}]);
  tela.abrirAcaoFiscal_('E/1','folha');
  assert.equal(tela.window.location.href,'');
  await tela.abrirAcaoFiscal_('E/1','recebimento');
  await tela.abrirSaidasEventoFinanceiro_('E/1');
  assert.deepEqual(chamadas,[['recebimento','E/1'],['obrigacao','E/1']]);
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
    {...base,idEvento:'D',nomeEvento:'Evento D',acoes:{podeRegistrarFolha:true},comissao:comissao('PENDENTE'),alertas:['FOLHA_NAO_REGISTRADA']},
    {...base,idEvento:'E',nomeEvento:'Evento E',comissao:comissao('PARCIAL'),totalRecebido:100,
      bv:{valor:100,pendente:true,situacao:'AGUARDANDO_RECEBIMENTO'},acoes:{podePagarBV:true}},
    {...base,idEvento:'F',nomeEvento:'Evento F',comissao:comissao('QUITADO')}
  ];
  vm.runInContext(`
    perfilAtualNorm = 'proprietario';
    fiscalEventosCache = eventos;
    fiscalFolhasConferidas = true;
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
  assert.match(todos,/Criar folha/);
  assert.match(todos,/Mais ações/);
  assert.doesNotMatch(todos,/>Editar<|>Saídas<|>Reconciliar</);
  assert.match(todos,/Ver divergência/);
  tela.folhas = [{id:'F1',idEvento:'D'}];
  vm.runInContext('fiscalFolhasPorEvento = FiscalizacaoConsulta.agruparFolhas(folhas)',tela);
  const pendente = filtrar('FOLHA_PENDENTE');
  assert.match(pendente,/Conferir folha/);
  assert.doesNotMatch(pendente,/Criar folha|Folha de custos não registrada/);
  assert.doesNotMatch(filtrar('SEM_FOLHA'),/Evento D/);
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

test('o resumo separa a comissão já gerada e pendente da parcela futura', () => {
  const resumo = window.CentralResumo;
  const render = comissao => resumo.saidas([{nome:'Comissão', estado:'PARCIAL', comissao}]);
  const dados = {prevista:1250, paga:0, gerada:1071.43};
  const parcial = render(dados);
  assert.match(parcial, /A pagar<\/dt><dd[^>]*>R\$\s1\.071,43/);
  assert.match(parcial, /A gerar<\/dt><dd>R\$\s178,57/);
  assert.match(render({...dados, paga:500}), /A pagar<\/dt><dd[^>]*>R\$\s571,43/);
  assert.doesNotMatch(render({...dados, cancelado:true}), /A gerar/);
  const quitada = render({...dados, paga:1250, gerada:1250});
  assert.match(quitada, /A pagar<\/dt><dd[^>]*>R\$\s0,00/);
  assert.doesNotMatch(quitada, /A gerar/);
  assert.doesNotMatch(render(null), /A pagar|A gerar/);
});

test('a consulta por pessoa inclui o último dia do mês e escapa descrições do relatório', () => {
  const h = window.HistoricoPessoa;
  assert.equal(h.intervalo('mes','2028','02').fim,'2028-02-29');
  assert.equal(h.intervalo('ano','2026').inicio,'2026-01-01');
  assert.equal(h.intervalo('intervalo','','','2026-12-22','2027-01-02').fim,'2027-01-02');
  const html = h.grupoHtml({titulo:'Apurado na folha',total:500,
    itens:[{data:'2026-12-22',valor:500,descricao:'<teste>',detalhes:['<ajuste>'],id:'F1'}]});
  assert.match(html,/&lt;teste&gt;/);
  assert.match(html,/&lt;ajuste&gt;/);
  assert.doesNotMatch(html,/pagamento confirmado/);
});
