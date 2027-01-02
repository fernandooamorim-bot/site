const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const fonte = fs.readFileSync(path.join(__dirname,'../gestao-eventos-financeiro.js'),'utf8');
const pedido = {categoria:'DESPESA_BANDA', referencia:'12345678-abcd-4321-8765-123456789abc:2026-02',
  arquivoBase64:'YQ==', mimeType:'application/pdf', nomeArquivo:'teste.pdf'};

function ambienteComprovanteBanda(homologacao) {
  const pastas = [], arquivos = [];
  const pasta = {getId:()=> 'teste',createFile:blob=>{
    arquivos.push(blob);
    return {setDescription(){},getId:()=> 'teste',getName:()=>blob.nome,getUrl:()=> 'https://example.org/teste'};
  }};
  const c = vm.createContext({
    exigirPerfilProprietario_(){}, agendaEhHomologacao_:()=>homologacao,
    DriveApp:{getRootFolder:()=>pasta}, obterConfig:()=> '',
    obterNomeBaseComprovante_:()=> 'evento-ficticio',
    getOrCreateFolderFinanceiro_:(p,nome)=>{pastas.push(nome);return pasta;},
    getUsuarioAtual:()=>({email:'teste@example.org'}), Session:{getScriptTimeZone:()=> 'America/Fortaleza'},
    Utilities:{base64Decode:()=>[1],formatDate:()=> '20260201-120000',getUuid:()=> '12345678',
      newBlob:(bytes,tipo,nome)=>({tipo,nome})}
  });
  vm.runInContext(fonte.slice(fonte.indexOf('function apiUploadComprovante('),fonte.indexOf('function diagnosticarAutorizacaoDriveComprovantes(')),c);
  return {c,pastas,arquivos};
}

test('comprovante de banda usa pasta isolada na homologação e referência da parcela',()=>{
  for(const hom of [true,false]){
    const {c,pastas,arquivos}=ambienteComprovanteBanda(hom);
    for(const mimeType of ['image/png','image/jpeg','application/pdf']){
      assert.equal(c.apiUploadComprovante({...pedido,mimeType}).sucesso,true);
    }
    assert.equal(arquivos.length,3);
    assert.match(arquivos[0].nome,/^COMP-DESPESA_BANDA-.*-2026-02-.*\.png$/);
    assert.equal(pastas.includes('Agenda FA - Homologação - Central Financeira'),hom);
    assert.equal(pastas.at(-1),'Despesas da Banda');
  }
});

test('anexo de recebimento em homologação usa a pasta isolada de testes',()=>{
  const {c,pastas,arquivos}=ambienteComprovanteBanda(true);
  c.apiUploadComprovante({...pedido,categoria:'RECEBIMENTO',referencia:'TST-01'});
  assert.equal(arquivos.length,1);
  assert.deepEqual(pastas,['Agenda FA - Homologação - Central Financeira']);
});

test('upload de banda inválido ou sem autorização não grava arquivo',()=>{
  const {c,arquivos}=ambienteComprovanteBanda(true);
  assert.throws(()=>c.apiUploadComprovante({...pedido,referencia:'invalida'}));
  assert.throws(()=>c.apiUploadComprovante({...pedido,mimeType:'text/html'}));
  c.Utilities.base64Decode=()=>({length:2097153});
  assert.throws(()=>c.apiUploadComprovante(pedido),/2MB/);
  c.Utilities.base64Decode=()=>[1];
  c.exigirPerfilProprietario_=()=>{throw new Error('Acesso negado');};
  assert.throws(()=>c.apiUploadComprovante(pedido),/Acesso negado/);
  assert.equal(arquivos.length,0);
});
