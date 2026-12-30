const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function ambienteVinculos() {
  const linhas = [
    ['ID','NOME','ENDERECO','MAPS','OBS','DATA','CIDADE','ESTADO','STATUS'],
    [7,'Espaço Sol','Rua Um','','','','Fortaleza','CE','ATIVO'],
    [2,'Salão Antigo','','','','','','','INATIVO']
  ];
  let ocupado = false;
  const sheet = {
    getLastRow: () => linhas.length,
    getLastColumn: () => linhas[0].length,
    getRange: (inicio, coluna, n = 1, largura = 1) => ({
      getValues: () => linhas.slice(inicio-1,inicio-1+n).map(r => r.slice(coluna-1,coluna-1+largura)),
      setValue: valor => { linhas[inicio-1][coluna-1] = valor; }
    }),
    appendRow: linha => { assert.ok(ocupado); linhas.push(linha); }
  };
  const c = vm.createContext({
    SpreadsheetApp: {getActiveSpreadsheet:()=>({getSheetByName:()=>sheet}), flush(){}},
    LockService: {getScriptLock:()=>({
      tryLock(){ if (ocupado) return false; ocupado = true; return true; },
      releaseLock(){ ocupado = false; }
    })}
  });
  for (const f of ['cadastros-rapidos','gestao-eventos-utils']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'), c);
  }
  return {c,linhas};
}

test('busca e cadastro de local usam a mesma grafia normalizada e preservam o endereço', () => {
  const {c,linhas} = ambienteVinculos();
  assert.equal(c.buscarEnderecosVinculo({q:'e'}).length,0);
  const indice = c.buscarEnderecosVinculo({indice:true});
  assert.equal(indice.length,1);
  assert.equal(indice[0].id,7);
  assert.equal(c.buscarEnderecosVinculo({indice:'true'}).length,0);
  const lista = c.buscarEnderecosVinculo({q:'espaco  sol'});
  assert.equal(lista[0].id,7);
  assert.equal(lista[0].exato,true);
  assert.match(lista[0].detalhe,/Fortaleza/);
  assert.equal(c.regularizarLocal({nome:' ESPACO SOL '}).id,'7');
  assert.equal(c.cadastrarEnderecoRapido({nomeLocal:'Espaço  Sol'}).idExistente,7);
  assert.equal(c.regularizarLocal({nome:'Salão Antigo'}).sucesso,false);
  assert.equal(linhas.length,3);
  const criado = c.cadastrarEnderecoRapido({nomeLocal:'Novo local',cidade:'Natal',enderecoCompleto:'Rua A'});
  assert.equal(criado.id,8);
  assert.equal(linhas[3][2],'Rua A');
  assert.equal(linhas[3][6],'Natal');
  assert.equal(c.regularizarLocal({nome:'NOVO LOCAL'}).acao,'vinculado');
  assert.equal(linhas.length,4);
});

test('cadastro rápido de contratante é repetível e exige escolha entre homônimos', () => {
  const {c,linhas} = ambienteVinculos();
  linhas.splice(1);
  assert.equal(c.regularizarContratante({nome:'João Teste'}).acao,'criado');
  assert.equal(c.regularizarContratante({nome:' joao  teste '}).acao,'vinculado');
  assert.equal(c.cadastrarContratanteRapido({nome:'JOAO TESTE'}).sucesso,false);
  assert.equal(linhas.length,2);
  linhas.push([2,'João Teste','','','','','ATIVO']);
  assert.equal(c.buscarContratantesVinculo({q:'joao'}).length,2);
  assert.equal(c.regularizarContratante({nome:'João Teste'}).sucesso,false);
  assert.equal(linhas.length,3);
});

test('índice de cadastros grandes usa a busca por termo', () => {
  const {c,linhas} = ambienteVinculos();
  for (let i=0; i<2000; i++) linhas.push([i+10,'Outro '+i]);
  assert.equal(c.buscarEnderecosVinculo({indice:true}),null);
  assert.equal(c.buscarEnderecosVinculo({q:'Espaço Sol'})[0].id,7);
});
