const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const frontendDir = fs.existsSync('FRONTEND') ? 'FRONTEND' : '.';
const html = fs.readFileSync(`${frontendDir}/agenda.html`,'utf8');
const source = html.slice(html.indexOf('    let cancelamentoEmAndamento_'),html.indexOf('    let retornoAgenda_ = null;'));
test('agenda confirma valores, preserva confirmação financeira na etapa fiscal e libera interface',async()=>{
  const calls=[],confirmations=[],button={disabled:false,setAttribute(){},removeAttribute(){}};
  const ctx=vm.createContext({
    document:{querySelectorAll:()=>[button],getElementById:()=>null},
    modoConsultaOfflineAtivo:()=>false,prompt:()=> 'Desistência com retenção',confirm:s=>{confirmations.push(s);return true;},alert:s=>{throw Error(s);},
    UI:{showToast(){}},AppState:{},AgendaController:{limparCachePersistente(){},async carregarEventosComCache(){},atualizarFiltrosAnuaisRapidos(){}},FiltroManager:{aplicarFiltroRapido(){}},
    Auth:{async apiCall(action,args){calls.push(JSON.parse(JSON.stringify(args)));if(calls.length===1)return {requerConfirmacaoFinanceira:true,plano:{recebido:4950,estornado:0,retido:4950,comissao:395,bv:1000,nf:0,folha:0,resultado:3555,confirmacao:'snapshot'}};if(calls.length===2)return {requerConfirmacaoFiscal:true};return {sucesso:true};}}
  });
  vm.runInContext(source,ctx);
  await ctx.cancelarRegistro('EV-1');
  assert.equal(calls.length,3);assert.equal(calls[2].confirmacaoFinanceira,'snapshot');assert.equal(calls[2].confirmarSituacaoFiscal,true);
  assert.ok(confirmations.some(s=>s.includes('4.950,00')&&s.includes('Cancelar não realiza reembolso')));
  assert.equal(button.disabled,false);
});
test('scripts inline dos arquivos modificados têm sintaxe válida',()=>{
  for(const file of ['agenda.html','central-financeira.html','dashboard-gestao.html']) {
    for(const match of fs.readFileSync(`${frontendDir}/${file}`,'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if(/\bsrc\s*=/.test(match[1])||/application\/ld\+json/.test(match[1]))continue;
      new vm.Script(match[2],{filename:file});
    }
  }
});
