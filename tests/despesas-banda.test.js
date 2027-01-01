const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function ambienteDespesasTeste() {
  const abas = {};
  function criar(nome) {
    const linhas = [];
    abas[nome] = {
      linhas,
      getLastRow: () => linhas.length,
      getLastColumn: () => linhas[0].length,
      getRange: () => ({ getValues: () => linhas }),
      appendRow: row => linhas.push(row)
    };
    return abas[nome];
  }
  const livro = criar('MOVIMENTACOES_FINANCEIRAS');
  livro.appendRow('ID_MOVIMENTACAO TIPO_MOVIMENTACAO NATUREZA ID_EVENTO NOME_EVENTO DATA_MOVIMENTACAO VALOR FORMA_PAGAMENTO CONTRAPARTE ID_CONTRAPARTE LINK_COMPROVANTE OBSERVACOES PROCESSADO_POR TIMESTAMP INCLUIDO_EM_FECHAMENTO STATUS'.split(' '));
  const fechamentos = criar('FECHAMENTOS_COMISSAO');
  fechamentos.appendRow(['SNAPSHOT_FECHAMENTO']);
  const contexto = vm.createContext({
    Date, abas, livro, fechamentos,
    exigirPerfilProprietario_() {},
    normalizarData: v => v instanceof Date ? v : new Date(v+'T12:00:00'),
    Utilities: {formatDate: d => d.toLocaleDateString('sv-SE'), getUuid: () => 'encerramento'},
    SpreadsheetApp: {getActive: () => ({getSheetByName: nome => abas[nome], insertSheet: criar})},
    LockService: {getDocumentLock: () => ({waitLock(){},releaseLock(){}})},
    buscarVendedor: () => ({nome:'Teste'}),
    resolverProcessadoPorFinanceiro_: () => 'teste',
    appendRowComVerificacao_: (aba,row) => aba.appendRow(row),
    bvObrigacaoInvalidarCachesFinanceiros_() {}
  });
  for (const arquivo of ['dashboard-gestao-v2','dashboard-gestao-v2-inteligencia','despesas-banda']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',arquivo+'.js'),'utf8'),contexto);
  }
  const util = vm.createContext({Date});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','gestao-eventos-utils.js'),'utf8'),util);
  contexto.sequenciasMovimento_ = util.sequenciasMovimento_;
  contexto.reservarMovimento_ = util.reservarMovimento_;
  return contexto;
}

const cadastro = {operacao:'criar', operationKey:crypto.randomUUID(), inicio:'2024-01-31', mensal:'1',
  categoria:'Produção', descricao:'Teste', beneficiario:'Equipe', valor:'42.25', vendedor:'10'};
const chave = cadastro.operationKey + ':2024-02';

test('consulta sem criação, fim do mês, repetição e encerramento', () => {
  const c = ambienteDespesasTeste();
  assert.equal(c.consultarBanda_('2024').itens.length,0);
  assert.equal(c.abas.DESPESAS_BANDA,undefined);
  c.alterarBanda_(cadastro);
  c.alterarBanda_(cadastro);
  assert.throws(()=>c.alterarBanda_({...cadastro,operationKey:crypto.randomUUID()}));
  assert.equal(c.consultarBanda_('2024').itens[1].vencimento,'2024-02-29');
  assert.equal(c.consultarBanda_('2025').itens[1].vencimento,'2025-02-28');
  c.alterarBanda_({operacao:'encerrar',chave});
  assert.equal(c.consultarBanda_('2024').itens.length,1);
  assert.equal(c.livro.linhas.length,1);
});

test('avulsa em outro ano, baixa repetida e caixa sem evento', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_({...cadastro,mensal:'0',vendedor:''});
  const baixa = {operacao:'pagar',chave:cadastro.operationKey+':2024-01',data:'2025-02-01'};
  c.alterarBanda_(baixa);
  c.alterarBanda_(baixa);
  assert.equal(c.livro.linhas.length,2);
  assert.equal(c.consultarBanda_('2024').itens.length,1);
  assert.equal(c.consultarBanda_('2024').fluxo[1].saidas,0);
  assert.equal(c.consultarBanda_('2025').fluxo[2].caixaLiquido,-42.25);
  assert.equal(c.livro.linhas[1][3],'');
  assert.throws(()=>c.alterarBanda_({...baixa,operacao:'encerrar'}));
});

test('pagamento conjunto usa a data da baixa e impede novo crédito ou segundo fechamento', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_(cadastro);
  const mov = c.livro.linhas;
  mov.push(['MOV','COMISSAO_GERADA','SAÍDA','E','Evento','2024-01-01',10,'','','','','','','','F','PROCESSADO']);
  assert.throws(()=>c.prepararFechamentoBanda_('11',chave,[],mov));
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[{tipo:'CREDITO',valor:42.25}],mov));
  const ajustes = [];
  c.prepararFechamentoBanda_('10',chave,ajustes,mov);
  assert.equal(ajustes[0].valor,42.25);
  c.fechamentos.appendRow([JSON.stringify({parcelaBanda:chave,idFechamento:'F',dataFechamento:'2024-02-20T12:00:00Z'})]);
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[],mov));
  c.alterarBanda_({operacao:'pagar',chave,data:'2024-02-21'});
  const fluxo = c.consultarBanda_('2024').fluxo;
  assert.equal(fluxo[1].saidas,0);
  assert.equal(fluxo[2].saidas,52.25);
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[],mov));
});

test('validação de valor, data e permissão no servidor', () => {
  const c = ambienteDespesasTeste();
  assert.throws(()=>c.alterarBanda_({...cadastro,valor:'0'}));
  assert.throws(()=>c.alterarBanda_({...cadastro,inicio:'2024-02-31'}));
  c.exigirPerfilProprietario_ = () => {throw Error('restrito')};
  assert.throws(()=>c.alterarBanda_(cadastro),/restrito/);
  assert.throws(()=>c.consultarBanda_('2024'),/restrito/);
});

test('caixa considera a data do fechamento, estornos e apenas pagamentos processados', () => {
  const c = ambienteDespesasTeste();
  c.fechamentos.linhas[0] = ['ID_FECHAMENTO','STATUS','DATA_GERACAO'];
  c.fechamentos.appendRow(['F','CONFIRMADO','2025-01-03']);
  const movimento = (tipo, valor, status = 'PROCESSADO') => {
    const comissao = tipo === 'COMISSAO_GERADA';
    const natureza = tipo === 'RECEBIMENTO_CLIENTE' ? 'ENTRADA' : 'SAÍDA';
    c.livro.appendRow(['MOV',tipo,natureza,'E','Teste',comissao ? '2024-12-17' : '2025-01-03',
      valor,'','','','','','','',comissao ? 'F' : '',status]);
  };
  movimento('COMISSAO_GERADA',10);
  movimento('RECEBIMENTO_CLIENTE',200);
  movimento('ESTORNO_RECEBIMENTO',20);
  movimento('BV_EVENTO',3);
  movimento('FOLHA_EVENTO',12);
  movimento('NF_EVENTO',5);
  movimento('NF_EVENTO',5,'CANCELADO');
  movimento('BV_EVENTO',3,'PENDENTE');
  c.alterarBanda_({...cadastro, categoria:'Equipamentos', mensal:'0', vendedor:''});
  c.alterarBanda_({operacao:'pagar', chave:cadastro.operationKey + ':2024-01', data:'2025-01-03'});
  assert.equal(c.consultarBanda_('2024',true).fluxo[12].saidas,0);
  const jan = c.consultarBanda_('2025',true).fluxo[1];
  assert.equal(jan.entradasLiquidas,180);
  assert.equal(jan.saidas,72.25);
  assert.equal(jan.caixaLiquido,107.75);
  assert.equal(jan.nfQtd,1);
  assert.equal(jan.bvQtd,1);
});

test('dashboard contratual ignora a ajuda e conserva a data original da comissão', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_({...cadastro, inicio:'2024-01-31'});
  const mov = c.livro.linhas;
  mov.push(['MOV','COMISSAO_GERADA','SAÍDA','E','Evento','2024-01-01',10,'','','10','','','','','F','PROCESSADO']);
  const antes = c.dashboardV2LivroInteligencia_(mov,2024);
  c.fechamentos.appendRow([JSON.stringify({parcelaBanda:chave,idFechamento:'F',dataFechamento:'2024-02-20T12:00:00Z'})]);
  c.alterarBanda_({operacao:'pagar',chave,data:'2024-02-20'});
  assert.deepEqual(c.dashboardV2LivroInteligencia_(mov,2024),antes);
  const banda = c.consultarBanda_('2024',true);
  assert.equal(banda.fluxo[1].saidas,0);
  assert.equal(banda.fluxo[2].saidas,52.25);
  assert.equal(banda.historico[2024].fixas,42.25);
});

const extensao = ['ORIGEM_FINANCEIRA','CATEGORIA_FINANCEIRA','ID_DESPESA_ORIGEM'];

test('parcela mensal mantém vínculo, categoria e baixa única com histórico misto', () => {
  const c = ambienteDespesasTeste();
  const linhas = c.livro.linhas;
  c.alterarBanda_({...cadastro,vendedor:'',categoria:'Equipamentos'});
  const janeiro = {operacao:'pagar',chave:cadastro.operationKey+':2024-01',data:'2024-01-31'};
  c.alterarBanda_(janeiro);
  const antigo = JSON.stringify(linhas[1]);
  const antes = JSON.stringify(c.consultarBanda_('2024',true));
  linhas[0].push(...extensao);
  c.alterarBanda_(janeiro);
  assert.equal(JSON.stringify(c.consultarBanda_('2024',true)),antes);
  c.alterarBanda_({operacao:'pagar',chave,data:'2024-02-29'});
  assert.equal(linhas.length,3);
  assert.equal(JSON.stringify(linhas[1]),antigo);
  assert.deepEqual(Array.from(linhas[2].slice(16)),['BANDA','Equipamentos',cadastro.operationKey]);
  assert.equal(c.consultarBanda_('2024',true).historico[2024].investimentos,84.5);
});

test('livro com extensões fora de ordem preserva campos legados e separa eventos', () => {
  const c = ambienteDespesasTeste();
  const sh = c.livro;
  const h = sh.linhas[0];
  sh.getName = () => 'MOVIMENTACOES_FINANCEIRAS';
  sh.getRange = (r,col,n,w) => ({getValues:()=>[sh.linhas[r-1].slice(col-1,col-1+w)]});
  c.SpreadsheetApp.flush = () => {};
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','gestao-eventos-financeiro.js'),'utf8'),c);
  const linha = ['mov','NF_EVENTO','SAÍDA','e',...Array(12).fill('')];
  c.appendRowComVerificacao_(sh,linha,'teste');
  assert.deepEqual(sh.linhas[1],linha);
  h.push('OUTRA',extensao[1],extensao[2],extensao[0]);
  for (const tipo of ['NF_EVENTO','BV_EVENTO','BV_GERADO','FOLHA_EVENTO','RECEBIMENTO_CLIENTE','COMISSAO_GERADA','AJUSTE_COMISSAO_ESTORNO','ESTORNO_RECEBIMENTO']) {
    const entrada = [...linha];
    entrada[1] = tipo;
    c.appendRowComVerificacao_(sh,entrada,'teste');
    const gravada = sh.linhas.at(-1);
    assert.deepEqual(gravada.slice(0,16),entrada);
    assert.equal(gravada[16],'');
    assert.ok(gravada[17]);
    assert.equal(gravada[18],'');
    assert.equal(gravada[19],'EVENTO');
  }
  for (const tipo of ['WOOVI','DESPESA_BANDA']) {
    const outra = ['id',tipo,'','e'];
    assert.equal(c.classificarMovimentoEvento_(sh,outra),outra);
  }
});

test('créditos do gerador viram avulsas uma vez mesmo com nova leitura, sem transformar débitos em despesas', () => {
  const c = ambienteDespesasTeste();
  c.Utilities.getUuid = () => crypto.randomUUID();
  c.livro.linhas[0].push(...extensao);
  const ajustes = [{tipo:'CREDITO',valor:500,descricao:'Ajuda de custo'},
    {tipo:'CREDITO',valor:35,descricao:'Transporte'},{tipo:'DEBITO',valor:15}];
  const vinculo = c.prepararFechamentoBanda_('10','',ajustes,c.livro.linhas,535);
  const montar = itens => c.adicionaisFechamentoBanda_(vinculo,itens,'10','Teste','2024-02-10','F',535);
  assert.throws(()=>montar([...ajustes,ajustes[0]]),/repetido/);
  const adicionais = montar(ajustes);
  assert.equal(adicionais.length,2);
  c.baixarAdicionaisBanda_(vinculo.base,adicionais,'');
  c.baixarAdicionaisBanda_(c.lerBanda_(),adicionais,'');
  assert.equal(c.livro.linhas.length,3);
  assert.equal(c.abas.DESPESAS_BANDA.linhas.length,3);
  assert.equal(c.consultarBanda_('2024',true).historico[2024].extras,535);
  assert.equal(c.consultarBanda_('2024').itens.length,2);
  for (const row of c.livro.linhas.slice(1)) {
    assert.equal(row[14],'F');
    assert.equal(row[16],'BANDA');
    assert.equal(row[3],'');
  }
});

test('parcela da Central não é copiada como crédito manual no mesmo fechamento', () => {
  const c = ambienteDespesasTeste();
  c.alterarBanda_(cadastro);
  const ajustes = [{tipo:'CREDITO',valor:20,descricao:'Transporte'}];
  const vinculo = c.prepararFechamentoBanda_('10',chave,ajustes,c.livro.linhas,62.25);
  const extras = c.adicionaisFechamentoBanda_(vinculo,ajustes,'10','Teste','2024-02-10','F',62.25);
  assert.equal(extras.length,1);
  assert.equal(extras[0].valor,20);
  assert.equal(ajustes.length,2);
});

const completa = [...extensao,'COMPETENCIA_DESPESA'];

test('MOV usa a data de caixa e competência identifica o vencimento, mesmo em outro ano', () => {
  const c = ambienteDespesasTeste(), linhas = c.livro.linhas;
  linhas[0].push(...completa);
  linhas.push(['MOV-20250104-008','RECEBIMENTO_CLIENTE'],['MOV-20250104-003','NF_EVENTO']);
  c.alterarBanda_({...cadastro,vendedor:''});
  const pagar = {operacao:'pagar',chave:cadastro.operationKey+':2024-12',data:'2025-01-04'};
  c.alterarBanda_(pagar);
  c.alterarBanda_(pagar);
  assert.equal(linhas.length,4);
  assert.equal(linhas[3][0],'MOV-20250104-009');
  assert.equal(c.dataBanda_(linhas[3][19]),'2024-12-01');
  assert.equal(linhas[3][18],cadastro.operationKey);
  assert.equal(c.consultarBanda_('2024').itens[11].pagamento,pagar.data);
  assert.throws(()=>c.alterarBanda_({...pagar,data:'2025-01-05'}),/paga/);
  assert.equal(c.consultarBanda_('2025',true).historico[2025].fixas,42.25);
});

test('migração mantém leitura mista, inclusive quando a origem estava vazia, e recusa ambiguidade', () => {
  const c = ambienteDespesasTeste(), linhas=c.livro.linhas;
  c.alterarBanda_(cadastro);
  const baixa={operacao:'pagar',chave,data:'2024-03-03'};
  c.alterarBanda_(baixa);
  const antes=JSON.stringify(c.consultarBanda_('2024',true));
  linhas[0].push('COMPETENCIA_DESPESA',...extensao);
  c.alterarBanda_(baixa);
  assert.equal(linhas.length,2);
  const legado=linhas[1].slice();
  linhas[1][0]='MOV-20240303-001';
  assert.throws(()=>c.alterarBanda_(baixa),/competência/);
  linhas[1][16]='2024-02';
  linhas[1][19]=cadastro.operationKey;
  assert.equal(JSON.stringify(c.consultarBanda_('2024',true)),antes);
  c.alterarBanda_(baixa);
  assert.throws(()=>c.prepararFechamentoBanda_('10',chave,[],linhas));
  linhas.push(legado);
  assert.throws(()=>c.lerBanda_(),/duas baixas/);
  linhas[2][16]='2024-01';
  assert.throws(()=>c.lerBanda_(),/competência/);
});

test('dois adicionais do fechamento reservam IDs distintos após ajuste por estorno', () => {
  const c=ambienteDespesasTeste(), linhas=c.livro.linhas;
  linhas[0].push(...completa);
  const base=c.lerBanda_();
  base.dados=linhas.slice();
  linhas.push(['MOV-20240101-004','AJUSTE_COMISSAO_ESTORNO']);
  const extras=[1,2].map(i=>({id:crypto.randomUUID(),inicio:'2024-01-01',valor:i,descricao:'Extra',categoria:'Comercial',beneficiario:'Teste',vendedor:'10',fechamento:'F'}));
  c.baixarAdicionaisBanda_(base,extras,'');
  c.baixarAdicionaisBanda_(c.lerBanda_(),extras,'');
  assert.deepEqual(linhas.slice(2).map(r=>r[0]),['MOV-20240101-005','MOV-20240101-006']);
  assert.ok(linhas.slice(2).every(r=>r[14]==='F' && c.dataBanda_(r[19])==='2024-01-01'));
});

test('gerador de evento respeita sequência usada pela banda e ignora ID DB', () => {
  const hoje=new Date().toLocaleDateString('sv-SE').replace(/-/g,'');
  const ids=[['ID_MOVIMENTACAO'],['MOV-'+hoje+'-008'],['DB-'+hoje+'-999:x'],[42]];
  const sh={getLastRow:()=>ids.length,getRange:(...args)=>{assert.deepEqual(args,[1,1,ids.length,1]);return {getValues:()=>ids}}};
  const c=vm.createContext({Date,SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>sh})}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','gestao-eventos-utils.js'),'utf8'),c);
  c.getConfig=()=>({});
  assert.equal(c.gerarIDMovimentacao(),'MOV-'+hoje+'-009');
});

test('ajuda do fechamento e importações de PDF são fixas sem criar recorrência, baixa extra ou duplicidade', () => {
  const c = ambienteDespesasTeste();
  c.Utilities.getUuid = () => crypto.randomUUID();
  c.livro.linhas[0].push(...completa);
  c.alterarBanda_(cadastro);
  c.alterarBanda_({operacao:'pagar',chave,data:'2024-02-10'});
  const ajustes = [
    {tipo:'CREDITO',valor:500,descricao:'Ajuda de custo'},
    {tipo:'CREDITO',valor:35,descricao:'Transporte'}
  ];
  const vinculo = c.prepararFechamentoBanda_('10','',ajustes,c.livro.linhas,535);
  const adicionais = c.adicionaisFechamentoBanda_(vinculo,ajustes,'10','Pessoa Suetônio de Teste','2024-02-10','F',535);
  const importado = {...adicionais[0],id:crypto.randomUUID(),inicio:'2024-03-14',descricao:'Ajuda de custo · deslocamento',origemImportacao:'PDF:teste',fechamento:''};
  c.baixarAdicionaisBanda_(vinculo.base,[...adicionais,importado],'');
  c.baixarAdicionaisBanda_(c.lerBanda_(),[...adicionais,importado],'');
  const resposta = c.consultarBanda_('2024',true);
  assert.equal(resposta.historico[2024].fixas,1042.25);
  assert.equal(resposta.historico[2024].extras,35);
  const fixasAvulsas = resposta.itens.filter(i=>i.despesaFixa && !i.mensal);
  assert.equal(fixasAvulsas.length,2);
  assert.ok(fixasAvulsas.every(i=>i.pagamento));
  assert.equal(c.livro.linhas.length,5);
  assert.equal(c.consultarBanda_('2025',true).itens.filter(i=>!i.mensal).length,0);
  assert.equal(c.despesaFixaBanda_({...adicionais[0],beneficiario:'Outro vendedor'}),false);
  assert.equal(c.despesaFixaBanda_({...adicionais[0],fechamento:''}),false);
});

test('avulsa já paga registra uma única baixa na data real, com comprovante e competência original', () => {
  const c = ambienteDespesasTeste();
  c.livro.linhas[0].push(...completa);
  const pedido = {...cadastro, operacao:'criarPaga', mensal:'0', vendedor:'',
    data:'2025-02-01', link:'https://drive.google.com/file/d/teste/view'};
  c.alterarBanda_(pedido);
  c.alterarBanda_(pedido);
  assert.equal(c.abas.DESPESAS_BANDA.linhas.length,2);
  assert.equal(c.livro.linhas.length,2);
  const mov = c.livro.linhas[1];
  assert.match(mov[0],/^MOV-20250201-/);
  assert.equal(mov[10],pedido.link);
  assert.equal(c.dataBanda_(mov[19]),'2024-01-01');
  assert.equal(c.consultarBanda_('2025').fluxo[2].saidas,42.25);
  assert.throws(()=>c.alterarBanda_({...pedido,data:'2025-02-02'}),/já foi paga/);
  assert.throws(()=>c.alterarBanda_({...pedido,operationKey:crypto.randomUUID()}),/equivalente/);
  assert.equal(c.livro.linhas.length,2);
});

test('validação da baixa antecipada ocorre antes da primeira gravação', () => {
  const c = ambienteDespesasTeste();
  const pedido = {...cadastro, operacao:'criarPaga', mensal:'0', data:'2024-01-31'};
  for (const invalido of [{mensal:'1'},{data:''},{data:'2099-01-01'},{link:'javascript:alert(1)'}]) {
    assert.throws(()=>c.alterarBanda_({...pedido,...invalido}));
  }
  assert.equal(c.abas.DESPESAS_BANDA,undefined);
  assert.equal(c.livro.linhas.length,1);
});

test('retomar após falha entre cadastro e baixa ou após perda da resposta não duplica a despesa', () => {
  const c = ambienteDespesasTeste();
  const pedido = {...cadastro, operacao:'criarPaga', mensal:'0', data:'2024-01-31'};
  const gravar = c.appendRowComVerificacao_;
  c.appendRowComVerificacao_ = (aba,row) => {
    if (aba === c.livro) throw new Error('Falha simulada');
    gravar(aba,row);
  };
  assert.throws(()=>c.alterarBanda_(pedido),/Falha simulada/);
  c.appendRowComVerificacao_ = gravar;
  c.alterarBanda_(pedido);
  c.alterarBanda_(pedido);
  assert.equal(c.abas.DESPESAS_BANDA.linhas.length,2);
  assert.equal(c.livro.linhas.length,2);
  assert.equal(c.consultarBanda_('2024').itens[0].pagamento,pedido.data);
});

test('fechamento lista só parcelas abertas do vendedor, inclusive de outro ano', () => {
  const c = ambienteDespesasTeste();
  c.dataBanda_ = data => data.toLocaleDateString('sv-SE');
  c.Date = class extends Date { constructor(...args) { super(...(args.length ? args : ['2027-01-01T12:00:00'])); } };
  const consultar = () => c.parcelasPendentesVendedorBanda_('10').parcelas;
  assert.equal(consultar().length, 0);
  assert.equal(c.abas.DESPESAS_BANDA, undefined);
  const id = crypto.randomUUID();
  c.alterarBanda_({...cadastro, operationKey:id, inicio:'2026-12-31'});
  c.alterarBanda_({...cadastro, operationKey:crypto.randomUUID(), vendedor:'20'});
  const [dezembro, janeiro] = consultar();
  assert.equal(consultar().length, 2);
  assert.equal(dezembro.vencimento, '2026-12-31');
  assert.equal(janeiro.vencimento, '2027-01-31');
  const ajustes = [];
  const vinculo = c.prepararFechamentoBanda_('10', dezembro.chave, ajustes, c.livro.linhas, 0);
  assert.equal(ajustes.length, 1);
  assert.equal(c.adicionaisFechamentoBanda_(vinculo, ajustes, '10', 'Teste', '2027-01-01', 'F1', 0).length, 0);
  c.pagarBanda_(vinculo.base, vinculo.item, '2027-01-01', '', 'F1');
  assert.equal(consultar().length, 1);
  assert.equal(consultar()[0].chave, janeiro.chave);
  assert.throws(() => c.prepararFechamentoBanda_('10', dezembro.chave, [], c.livro.linhas, 0));
  assert.equal(c.livro.linhas.length, 2);
  c.exigirPerfilProprietario_ = () => { throw new Error('Acesso negado'); };
  assert.throws(consultar, /Acesso negado/);
});

test('vencidas atravessam anos, excluem hoje, futuras, canceladas e pagas', () => {
  const c = ambienteDespesasTeste();
  c.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : ['2027-01-01T12:00:00'])); }
  };
  const vencidas = () => c.consultarVencidasBanda_().itens;
  assert.equal(vencidas().length, 0);
  const criar = (inicio, mensal = '0') => {
    const operationKey = crypto.randomUUID();
    c.alterarBanda_({...cadastro, operationKey, inicio, mensal, vendedor:'', descricao:operationKey});
    return operationKey;
  };
  criar('2027-01-01');
  criar('2027-02-01');
  const cancelada = criar('2026-10-01');
  c.alterarBanda_({operacao:'encerrar', chave:cancelada+':2026-10'});
  criar('2026-12-31');
  criar('2026-11-30','1');
  assert.deepEqual(Array.from(vencidas(), i => i.vencimento), ['2026-11-30','2026-12-30','2026-12-31']);
  for (const i of vencidas()) c.alterarBanda_({operacao:'pagar', chave:i.chave, data:'2027-01-01'});
  assert.equal(vencidas().length, 0);
  assert.equal(c.livro.linhas.length, 4);
  c.exigirPerfilProprietario_ = () => { throw new Error('Acesso negado'); };
  assert.throws(vencidas, /Acesso negado/);
});
