const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../bv-pagamento.js'),'utf8'),{window});
const bv = window.BVPagamento;
const espera = {situacaoBV:'AGUARDANDO_RECEBIMENTO',valorRecebidoAteAgora:0,valorBV:100};
test('alerta de espera não apresenta ação rápida nem antecipação para administrador',()=>{
  assert.match(bv.aviso(espera),/Não pagar/);
  assert.doesNotMatch(bv.formulario(espera,false,'PAGAR'),/PAGAR|justificativaBV/);
  assert.throws(()=>bv.autorizacao(espera,false,'Acordo de antecipação'));
  assert.equal(bv.podePagar({totalRecebido:0,bv:{situacao:'LIBERADO'},acoes:{podePagarBV:true}}),false);
  assert.equal(bv.podePagar({totalRecebido:1,bv:{situacao:'LIBERADO'},acoes:{podePagarBV:true}}),true);
});
test('exceção do proprietário exige justificativa e permanece recolhida',()=>{
  assert.match(bv.formulario(espera,true,'PAGAR'),/<details class="bv-excecao">/);
  assert.throws(()=>bv.autorizacao(espera,true,'   '));
  assert.equal(bv.autorizacao(espera,true,'Acordo de antecipação').anteciparBV,'TRUE');
  assert.doesNotMatch(bv.formulario({...espera,situacaoBV:'PAGO'},true,'PAGAR'),/PAGAR/);
});
