const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function ambienteHistorico(perfil = 'Proprietário') {
  const leituras = [];
  const livro = [
    'ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO DATA_MOVIMENTACAO VALOR STATUS CONTRAPARTE ID_CONTRAPARTE INCLUIDO_EM_FECHAMENTO LINK_COMPROVANTE'.split(' '),
    ['M1','BV_EVENTO','SAÍDA','E1','14/12/2026',300,'PROCESSADO','BV'],
    ['M2','BV_EVENTO','SAÍDA','E2','15/12/2026','R$ 1.200,50','PROCESSADO','Parceiro','B1'],
    ['M3','BV_EVENTO','SAÍDA','E2','15/12/2026',200,'PENDENTE','Parceiro'],
    ['M4','RECEBIMENTO_CLIENTE','ENTRADA','E1','15/12/2026',4000,'PROCESSADO'],
    ['M5','NF_EVENTO','SAÍDA','E2','15/12/2026',200,'CANCELADO'],
    ['M6','COMISSAO_GERADA','SAÍDA','E1','01/10/2025',300,'PROCESSADO','Vendedor','V','F1'],
    ['M7','DESPESA_BANDA','SAÍDA','','20/12/2026',500,'PROCESSADO','Vendedor','V','F1'],
    ['M8','AJUSTE_COMISSAO_ESTORNO','SAÍDA','E1','28/12/2026',-12.34,'PROCESSADO'],
    ['M9','NF_EVENTO','SAÍDA','E2','24/12/2026',150,'PROCESSADO','Receita Federal']
  ];
  const abas = {
    EVENTOS: [['ID_EVENTO','DATA_EVENTO','NOME_EVENTO'],['E1','20/01/2027','Evento 1'],['E2','24/12/2026','Evento 2']],
    MOVIMENTACOES_FINANCEIRAS:livro,
    FECHAMENTOS_COMISSAO:[['ID_FECHAMENTO','DATA_GERACAO','STATUS','LINK_COMPROVANTE_PAGAMENTO'],
      ['F1','20/12/2026','CONFIRMADO','https://example.org/comprovante']]
  };
  const ctx = vm.createContext({
    Date,
    Utilities:{formatDate:d=>d.toISOString().slice(0,10)},
    SpreadsheetApp:{getActive:()=>({getSheetByName:n=>{
      leituras.push(n);
      const linhas = abas[n];
      return {getLastRow:()=>linhas.length,getLastColumn:()=>linhas[0].length,getRange:()=>({getValues:()=>linhas})};
    }})}
  });
  for(const f of ['api-auth','gestao-eventos-utils','dashboard-gestao-v2','despesas-banda','historico-financeiro']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),ctx);
  }
  ctx.getUsuarioAtual=()=>({PERFIL:perfil});
  ctx.obterNomeEventoExibicao_=e=>e[2];
  return {consultar:(ano,base)=>ctx.consultarHistoricoFinanceiro_({ano,base}),leituras};
}

test('o histórico recusa outros perfis antes de acessar as planilhas',()=>{
  for(const perfil of ['Administrador','Sócio','Músico','Produção','']){
    const {consultar,leituras}=ambienteHistorico(perfil);
    assert.throws(()=>consultar(2026,'movimento'),/FORBIDDEN_ACTION/);
    assert.equal(leituras.length,0);
  }
});
test('o recorte financeiro usa o fechamento e preserva a baixa da banda, sem duplicar',()=>{
  const {consultar,leituras}=ambienteHistorico();
  const resultado = consultar(2026,'movimento');
  assert.equal(leituras.length,3);
  assert.equal(new Set(leituras).size,3);
  assert.equal(resultado.itens.length,7);
  assert.equal(resultado.itens[0].valor,-12.34);
  assert.equal(resultado.itens.filter(i=>i.categoria==='nf').length,1);
  const comissao=resultado.itens.find(i=>i.categoria==='comissao');
  assert.equal(comissao.data,'2026-12-20');
  assert.equal(comissao.comprovante,'https://example.org/comprovante');
  assert.equal(resultado.itens.find(i=>i.id==='M1').pessoa,'');
  assert.equal(resultado.itens.find(i=>i.id==='M2').valor,1200.50);
  assert.equal(resultado.itens.find(i=>i.id==='M2').chave,'ID:B1');
  assert.equal(resultado.itens.filter(i=>i.categoria==='banda').length,1);
  assert.equal(consultar(2026,'evento').itens.length,2);
  assert.equal(consultar(2027,'evento').itens.length,4);
  assert.throws(()=>consultar(2026,'outro'),/referência/);
});
