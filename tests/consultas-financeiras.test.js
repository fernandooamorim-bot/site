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
  assert.match(f.tabela([ev],String,String,new Intl.NumberFormat('pt-BR'),()=>''),/BV · Não pagar/);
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
