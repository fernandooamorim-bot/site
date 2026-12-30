const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const crypto = require('node:crypto');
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
    Session:{getScriptTimeZone:()=> 'America/Fortaleza'},
    Utilities:{
      formatDate:d=>d.toISOString().slice(0,10),
      DigestAlgorithm:{SHA_256:'sha256'}, Charset:{UTF_8:'UTF-8'},
      computeDigest:(alg,txt)=>crypto.createHash(alg).update(txt).digest(),
      base64Encode:bytes=>Buffer.from(bytes).toString('base64'),
      newBlob:html=>({getAs:()=>({getBytes:()=>Buffer.from(html)})})
    },
    SpreadsheetApp:{getActive:()=>({getSheetByName:n=>{
      leituras.push(n);
      const linhas = abas[n];
      return {getLastRow:()=>linhas.length,getLastColumn:()=>linhas[0].length,getRange:()=>({getValues:()=>linhas})};
    }})}
  });
  for(const f of ['api-auth','gestao-eventos-utils','dashboard-gestao-v2','despesas-banda','historico-financeiro','integracao-folha-custos','relatorio-pdf-profissional','historico-pessoa']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),ctx);
  }
  ctx.getUsuarioAtual=()=>({PERFIL:perfil});
  ctx.obterNomeEventoExibicao_=e=>e[2];
  ctx.agendaEhHomologacao_=()=>true;
  return {consultar:(ano,base)=>ctx.consultarHistoricoFinanceiro_({ano,base}),leituras,ctx,abas};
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

const periodoPessoa = {inicio:'2026-12-20', fim:'2027-01-02', base:'movimento'};

test('consulta individual e PDF exigem proprietário antes de ler o livro', () => {
  const {ctx,leituras} = ambienteHistorico('Administrador');
  for (const pdf of ['0','1']) {
    assert.throws(()=>ctx.consultarHistoricoPessoa_({...periodoPessoa,pdf}), /FORBIDDEN_ACTION/);
  }
  assert.equal(leituras.length,0);
});

test('pagamentos, créditos e descontos atravessam o ano sem repetir o fechamento', () => {
  const {ctx,abas,leituras} = ambienteHistorico();
  const [cabecalho,f1] = abas.FECHAMENTOS_COMISSAO;
  cabecalho.push('ID_VENDEDOR','VALOR_FINAL','AJUSTE_CREDITO','AJUSTE_DEBITO','SNAPSHOT_FECHAMENTO');
  f1.push('V',700,500,100,JSON.stringify({ajustesDetalhados:[{tipo:'DEBITO',descricao:'Empréstimo · parcela 2',valor:100}]}));
  abas.FECHAMENTOS_COMISSAO.push(f1);
  const livro = abas.MOVIMENTACOES_FINANCEIRAS;
  livro.push(livro[7],['M10','DESPESA_BANDA','SAÍDA','','02/01/2027',0.01,'PROCESSADO','Vendedor','V']);
  livro.push(['M11','DESPESA_BANDA','SAÍDA','','02/01/2027',400,'PROCESSADO','Vendedor','V2']);
  livro.push(['M12','COMISSAO_GERADA','SAÍDA','E1','22/12/2026',200,'PENDENTE','Vendedor','V']);
  const consulta = ctx.consultarHistoricoPessoa_(periodoPessoa);
  assert.equal(leituras.length,3);
  const pessoa = consulta.pessoas.find(p=>p.id==='V');
  assert.equal(pessoa.ganhos,800.01);
  assert.equal(pessoa.anos[0].ano,'2027');
  assert.equal(pessoa.anos[0].valor,300);
  assert.equal(consulta.pessoas.find(p=>p.id==='V2').ganhos,400);
  assert.ok(pessoa.grupos.every(g=>g.categoria!=='fechamento'));
  assert.doesNotMatch(JSON.stringify(pessoa),/Empréstimo|Líquido dos fechamentos/);
  const pedido = {...periodoPessoa,pdf:'1',chave:pessoa.chave,revisao:pessoa.revisao};
  const html = Buffer.from(ctx.consultarHistoricoPessoa_(pedido).pdf,'base64').toString();
  assert.match(html,/800,01/);
  assert.match(html,/Comissões por ano do evento/);
  assert.doesNotMatch(html,/Empréstimo|Líquido dos fechamentos|700,00|400,00|V2|https:\/\//);
  livro[7][5] = 501;
  assert.equal(ctx.consultarHistoricoPessoa_(pedido).atualizar,true);
  const porEvento = ctx.consultarHistoricoPessoa_({inicio:'2027-01-01',fim:'2027-01-31',base:'evento'});
  assert.equal(porEvento.pessoas[0].ganhos,300);
  assert.equal(porEvento.pessoas[0].anos[0].ano,'2026');
  assert.equal(porEvento.pessoas[0].grupos.length,1);
});

test('somente folhas aplicadas entram como custo apurado, sem criar pagamento individual', () => {
  const {ctx,abas,leituras} = ambienteHistorico();
  ctx.agendaEhHomologacao_=()=>false;
  ctx.statusFinanceiroNormalizado_=s=>s;
  const folha = {id:'L1',idEvento:'E2',data:'24/12/2026',nomeEvento:'Evento <2>',statusAprovacao:'APROVADO',
    musicos:[{id:'M1',nome:'Integrante',valorBase:500,adicionalPassagem:50}]};
  ctx.folhaCustosProxy=()=>({data:[folha,folha,{...folha,id:'L2'},{...folha,id:'L3',statusAprovacao:'CANCELADO'}]});
  const livro = abas.MOVIMENTACOES_FINANCEIRAS;
  livro[0].push('REFERENCIA');
  for (const id of ['L1','L3']) livro.push(['M'+id,'FOLHA_EVENTO','SAÍDA','E2','01/01/2027',900,'PROCESSADO','','','','','FOLHA_PROP:'+id]);
  const consulta = ctx.consultarHistoricoPessoa_(periodoPessoa);
  assert.equal(leituras.length,3);
  const pessoa = consulta.pessoas.find(p=>p.id==='M1');
  assert.equal(pessoa.grupos[0].total,550);
  assert.equal(pessoa.grupos[0].titulo,'Apurado na folha');
  assert.equal(pessoa.ganhos,550);
  const pdf = ctx.consultarHistoricoPessoa_({...periodoPessoa,pdf:'1',chave:pessoa.chave,revisao:pessoa.revisao});
  assert.match(Buffer.from(pdf.pdf,'base64').toString(),/Evento &lt;2&gt;/);
});

test('112 folhas, inclusive baixas em outra data, agregam por integrante sem misturar a ajuda de custo', () => {
  const {ctx,abas} = ambienteHistorico();
  ctx.agendaEhHomologacao_=()=>false;
  ctx.statusFinanceiroNormalizado_=s=>s;
  const livro = abas.MOVIMENTACOES_FINANCEIRAS;
  livro[0].push('REFERENCIA','ID_DESPESA_ORIGEM');
  const folhas = [];
  for(let i=0;i<112;i++) {
    const data = new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
    const evento = 'EV'+i;
    const nomeEvento = 'Festa '+evento;
    const id = 'FL'+i;
    const integrante = {nome:'Artista Exemplo',id:i<93?'T01':'',total:250,funcao:'Baixo'};
    abas.EVENTOS.push([evento,data,nomeEvento]);
    folhas.push({id,data,nomeEvento,idEvento:i<103?evento:'',musicos:[integrante],
      totalMusicos:250,custoTotal:250,resumo:'MÚSICOS (1):\n• Artista Exemplo (Baixo) – R$ 250,00'});
    livro.push(['MOV'+i,'FOLHA_EVENTO','SAÍDA',evento,'28/04/2026',250,'PROCESSADO','','','','',i<103?'FOLHA_PROP:'+id:'']);
  }
  ctx.folhaCustosProxy=()=>({data:folhas});
  const regra = {id:'R1',integrante:{id:'T01',nome:'Artista Exemplo'}};
  abas.DESPESAS_BANDA = [['ID_REGISTRO','REGRA_JSON'],['R1',JSON.stringify(regra)]];
  for (let i=1;i<=12;i++) {
    livro.push(['D'+i,'DESPESA_BANDA','SAÍDA','','14/'+String(i).padStart(2,'0')+'/2026',100,
      'PROCESSADO','Artista','','','','','R1']);
  }
  const periodo = {inicio:'2026-01-01',fim:'2026-12-28',base:'movimento'};
  const consulta = ctx.consultarHistoricoPessoa_(periodo);
  const integrantes = consulta.pessoas.filter(p=>p.perfil==='Integrante');
  assert.equal(integrantes.length,1);
  const pessoa = integrantes[0];
  const apurado = pessoa.grupos.find(g=>g.titulo==='Apurado na folha');
  const analise = ctx.construirAnaliseCustosFolhas_(folhas,{dataInicio:periodo.inicio,dataFim:periodo.fim});
  assert.equal(apurado.itens.length,analise.folhasIncluidas);
  assert.equal(apurado.total,analise.total);
  assert.equal(apurado.itens.length,112);
  assert.equal(pessoa.grupos.find(g=>g.titulo==='Despesas da banda').total,1200);
  assert.equal(pessoa.ganhos,29200);
  assert.equal(pessoa.resumo.total,28000);
  assert.deepEqual(Array.from(pessoa.resumo.categorias,c=>c.titulo),['Despesas da banda','Folha de custos']);
  assert.equal(pessoa.estatisticas,undefined);
  const anual = ctx.consultarHistoricoPessoa_({...periodo,fim:'2026-12-31'}).pessoas.find(p=>p.id==='T01');
  assert.equal(anual.ganhos,29200);
  const encerrado = ctx.montarHistoricoPessoas_({...periodo,fim:'2026-12-31'},[
    {id:'D1',categoria:'banda',origem:'R1',pessoa:'Artista',valor:100,data:'2026-12-14',detalhe:'Ajuda de custo'}
  ],[{id:'L1',data:'2026-12-20',musicos:[{id:'T01',nome:'Artista Exemplo',total:500}]}],
  new Map([['R1',regra.integrante]]),true)[0];
  assert.equal(encerrado.ganhos,600);
  assert.equal(encerrado.estatisticas.media,50);
  assert.equal(encerrado.estatisticas.maior,600);
  const html = Buffer.from(ctx.gerarPdfHistoricoPessoa_(encerrado,periodo),'base64').toString();
  assert.match(html,/Total de ganhos registrados em 2026 · <b>R\$ 600,00/);
  assert.match(html,/Média mensal de ganhos/);
  assert.match(html,/dezembro/);
  const porEvento = ctx.consultarHistoricoPessoa_({...periodo,base:'evento'}).pessoas.find(p=>p.id==='T01');
  assert.equal(porEvento.ganhos,28000);
  assert.equal(porEvento.resumo.total,29200);
  assert.equal(porEvento.grupos.length,1);
  assert.equal(porEvento.grupos[0].total,apurado.total);
});

test('homônimos com códigos diferentes não absorvem registros sem identificação', () => {
  const {ctx} = ambienteHistorico();
  const folhas = ['A','B',''].map((id,i)=>({id:'F'+i,data:'2026-12-22',musicos:[{id,nome:'Artista',total:200}]}));
  const pessoas = ctx.montarHistoricoPessoas_(periodoPessoa,[],folhas);
  assert.equal(pessoas.length,3);
  assert.ok(pessoas.every(p=>p.grupos[0].total===200));
});

test('o código de uma função compartilhada mantém os valores individuais por nome', () => {
  const {ctx} = ambienteHistorico();
  const folhas = ['Ana','Bruno','Ana','Carla'].map((nome,i)=>({
    id:'F'+i,data:'2026-12-22',musicos:[{id:i===2?'':'T1',nome,total:100+i}]
  }));
  const pessoas = ctx.montarHistoricoPessoas_(periodoPessoa,[],folhas);
  assert.equal(pessoas.length,3);
  assert.equal(pessoas.find(p=>p.nome==='Ana').grupos[0].total,202);
  assert.equal(pessoas.find(p=>p.nome==='Bruno').grupos[0].total,101);
  assert.equal(pessoas.find(p=>p.nome==='Carla').grupos[0].total,103);
});

test('comissão sem fechamento conserva o ano conhecido do evento', () => {
  const {ctx,abas} = ambienteHistorico();
  abas.MOVIMENTACOES_FINANCEIRAS.push(['M10','COMISSAO_GERADA','SAÍDA','E2','21/12/2026',50,'PROCESSADO','Vendedor','V']);
  const pessoa = ctx.consultarHistoricoPessoa_(periodoPessoa).pessoas.find(p=>p.id==='V');
  assert.equal(pessoa.anos.find(a=>a.ano==='2026').valor,50);
  assert.equal(pessoa.anos.find(a=>a.ano==='2027').valor,300);
  const pdf = ctx.consultarHistoricoPessoa_({...periodoPessoa,pdf:'1',chave:pessoa.chave,revisao:pessoa.revisao});
  const html = Buffer.from(pdf.pdf,'base64').toString();
  assert.doesNotMatch(html,/Sem data/);
  assert.match(html,/Evento · 24\/12\/2026/);
});

test('resumo anual inclui bônus e ajuda de custo uma vez e exclui a conferência líquida', () => {
  const {ctx,abas} = ambienteHistorico();
  const livro = abas.MOVIMENTACOES_FINANCEIRAS;
  livro[0].push('OBSERVACOES');
  livro[7][11] = 'Comercial • Ajuda de custo • 2026-12';
  livro.push(['M10','DESPESA_BANDA','SAÍDA','','22/11/2026',1000,'PROCESSADO','Vendedor','V','','','Comercial • Bônus anual']);
  abas.FECHAMENTOS_COMISSAO[0].push('ID_VENDEDOR','VALOR_FINAL');
  abas.FECHAMENTOS_COMISSAO[1].push('V',700);
  const periodo = {inicio:'2026-01-01',fim:'2026-12-31',base:'movimento'};
  const dados = ctx.consultarHistoricoPessoa_(periodo);
  const pessoa = dados.pessoas.find(p=>p.id==='V');
  assert.equal(pessoa.ganhos,1800);
  assert.deepEqual(Array.from(pessoa.grupos,g=>g.titulo),['Bônus','Ajuda de custo','Comissões pagas']);
  assert.equal(pessoa.grupos.find(g=>g.titulo==='Ajuda de custo').total,500);
  assert.equal(pessoa.grupos.find(g=>g.titulo==='Bônus').total,1000);
  const resumo = ctx.montarHistoricoPessoas_(periodo,[
    {id:'A',categoria:'banda',idPessoa:'V',pessoa:'Vendedor',valor:500,data:'2026-12-20',detalhe:'Ajuda de custo'},
    {id:'B',categoria:'banda',idPessoa:'V',pessoa:'Vendedor',valor:1000,data:'2026-11-22',detalhe:'Bônus'},
    {id:'C',categoria:'comissao',idPessoa:'V',pessoa:'Vendedor',valor:300,data:'2026-12-20',dataEvento:'2025-12-20'}
  ],[],new Map(),true)[0];
  assert.equal(resumo.estatisticas.media,150);
  assert.equal(resumo.estatisticas.maior,1000);
  assert.equal(resumo.estatisticas.meses[0],11);
  const html = Buffer.from(ctx.gerarPdfHistoricoPessoa_(resumo,periodo),'base64').toString();
  assert.match(html,/Média mensal de ganhos/);
  assert.match(html,/novembro/);
  assert.match(html,/Ajuda de custo · R\$ 500,00/);
});

test('as duas referências usam o mesmo período e mantêm separados os ganhos e os eventos', () => {
  const {ctx,abas,leituras} = ambienteHistorico();
  const livro = abas.MOVIMENTACOES_FINANCEIRAS;
  abas.EVENTOS[0].push('STATUS_GERAL');
  abas.EVENTOS[2].push('CANCELADO');
  livro.push(['M10','COMISSAO_GERADA','SAÍDA','E2','10/11/2025',150,'PROCESSADO','Vendedor','V']);
  livro.push(['M11','COMISSAO_GERADA','SAÍDA','E2','21/12/2026',50,'PROCESSADO','Vendedor','V']);
  livro.push(['M12','COMISSAO_GERADA','SAÍDA','E2','21/12/2026',60,'PENDENTE','Vendedor','V']);
  livro.push(livro[10]);
  const periodo = {inicio:'2026-01-01',fim:'2026-12-31',base:'movimento'};
  const consulta = ctx.consultarHistoricoPessoa_(periodo);
  assert.equal(leituras.length,3);
  const pessoa = consulta.pessoas.find(p=>p.id==='V');
  assert.equal(pessoa.ganhos,850);
  assert.equal(pessoa.resumo.total,200);
  assert.equal(pessoa.semFechamento,50);
  assert.match(pessoa.resumo.aviso,/R\$ 50,00/);
  const pedido = {...periodo,pdf:'1',chave:pessoa.chave,revisao:pessoa.revisao};
  const html = Buffer.from(ctx.consultarHistoricoPessoa_(pedido).pdf,'base64').toString();
  assert.match(html,/Comissões pagas dos eventos de 2026 · <b>R\$ 200,00/);
  assert.match(html,/independentemente da data de pagamento/);
  assert.ok(html.indexOf('Comissões · <b>R$ 350,00') < html.indexOf('<h2>'));
  assert.ok(html.indexOf('data do pagamento não consta') > html.lastIndexOf('</table>'));
  const evento = ctx.consultarHistoricoPessoa_({...periodo,base:'evento'}).pessoas.find(p=>p.id==='V');
  assert.equal(evento.ganhos,200);
  assert.equal(evento.resumo.total,850);
  assert.equal(evento.grupos.length,1);
  assert.equal(evento.grupos[0].itens.length,2);
  assert.match(evento.grupos[0].itens[0].detalhes.join(' '),/Evento cancelado/);
  livro[10][5] = 151;
  assert.equal(ctx.consultarHistoricoPessoa_(pedido).atualizar,true);
});
