const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('somente a última busca após a pausa pode oferecer um vínculo ou cadastro', async () => {
  const chamadas = [];
  let timer;
  const elemento = () => ({
    filhos:[], classList:{add(){},remove(){}}, setAttribute(){}, focus(){},
    addEventListener(tipo,fn){this[tipo] = fn;},
    append(filho){this.filhos.push(filho);},
    replaceChildren(){this.filhos=[];}
  });
  const lista = elemento();
  const input = elemento();
  input.parentNode = elemento();
  const window = {};
  const contexto = {
    window, document:{getElementById:id=>id==='nomeLocal'?input:lista, createElement:elemento, addEventListener(){}},
    setTimeout(fn,ms){assert.equal(ms,250);timer=fn;}, clearTimeout(){timer=null;},
    Auth:{apiCall(acao,dados){return new Promise(resolve=>chamadas.push({acao,dados,resolve}));}}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../edicao-vinculos.js'),'utf8'),contexto);
  let vinculo;
  window.EdicaoVinculos.configurar({campo:'nomeLocal',acao:'buscarEnderecosVinculo',
    selecionar:(id,nome)=>{vinculo=[id,nome];}, criar(){}, completar(){}});
  assert.equal(chamadas.length,0);
  input.value='A';
  input.input();
  assert.equal(timer,null);
  input.value='Ab';
  input.input();
  input.value='Abc';
  input.input();
  const antiga = timer();
  assert.equal(chamadas.length,1);
  assert.equal(chamadas[0].dados.q,'Abc');
  input.value='Casa';
  input.input();
  const atual = timer();
  chamadas[1].resolve([{id:4,nome:'Casa',exato:true}]);
  await atual;
  chamadas[0].resolve([]);
  await antiga;
  assert.equal(lista.filhos.length,1);
  lista.filhos[0].onclick();
  assert.deepEqual(vinculo,[4,'Casa']);
  assert.equal(chamadas.length,2);
  window.EdicaoVinculos.carregar({locais:[{id:5,nome:'Espaço Sol'}, {id:6,nome:'Espaço Sol 2'}]});
  input.value = 'espaco  sol';
  input.input();
  assert.equal(timer,null);
  assert.equal(chamadas.length,2);
  assert.equal(lista.filhos.length,2);
  assert.equal(lista.filhos[0].textContent,'Espaço Sol · #5');
  input.value = 'Sol';
  input.input();
  assert.equal(chamadas.length,2);
  assert.equal(lista.filhos.length,4);
  window.EdicaoVinculos.invalidar('buscarEnderecosVinculo');
  input.input();
  assert.ok(timer);
  input.readOnly = true;
  input.input();
  assert.equal(timer,null);
});
