const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function carregarBackend() {
  const conta = 'proprietario@example.test';
  const estado = { perfil: 'Proprietário', acessos: 0, gravacoes: 0, logs: 0 };
  const contexto = vm.createContext({
    Utilities: { getUuid: () => 'id-ficticio' },
    Logger: { log() {} },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          aud: estado.audiencia, email: conta, email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 300
        })
      })
    }
  });
  for (const arquivo of ['ambiente-agenda.js', 'revisao-agenda.js', 'api-auth.js', 'gestao-eventos-crud.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8'), contexto);
  }
  Object.assign(contexto, {
    json: valor => valor,
    obterConfig: () => 1,
    requireUserByEmail: () => ({ EMAIL: conta, NOME: 'Pessoa fictícia', PERFIL: estado.perfil, VERSAO_SESSAO: 1 }),
    registrarUltimoAcessoBestEffort_: () => { estado.acessos++; },
    registrarErroApiDoPost_: () => { estado.logs++; },
    erroDeAutorizacaoPlanilha_: () => false,
    assinarTextoHex_: () => 'assinatura-fixture',
    base64UrlEncodeString_: texto => Buffer.from(texto).toString('base64url'),
    base64UrlDecodeToString_: texto => Buffer.from(texto, 'base64url').toString(),
    atualizarPreferenciaPaginaInicial_: () => { estado.gravacoes++; return { ok: true }; },
    exigirAcao: () => ({ PERFIL: estado.perfil }),
    listarEventosBootstrap: () => ({ eventos: [] }),
    carregarConfiguracoes: () => ({ AGENDA_CACHE_TIMEOUT: 300000 }),
    garantirConfiguracaoZapSignNaAbaConfig_: () => { estado.gravacoes++; }
  });
  estado.audiencia = vm.runInContext('AGENDA_REVISAO_CLIENT_ID', contexto);
  const post = (action, params) => contexto.doPost({ parameter: { ...params, action } });
  return { contexto, estado, post };
}

test('a revisão autentica o proprietário e consulta a agenda sem alterar a planilha', () => {
  const { estado, post } = carregarBackend();
  const login = post('verificarUsuario', { idToken: 'identidade-ficticia' });
  assert.equal(login.somenteConsulta, true);
  assert.equal(post('verificarUsuario', { sessionToken: login.sessionToken }).somenteConsulta, true);
  assert.equal(post('listarEventosBootstrap', { sessionToken: login.sessionToken }).ok, true);
  assert.equal(post('carregarConfiguracoes', { sessionToken: login.sessionToken }).AGENDA_CACHE_TIMEOUT, 300000);
  assert.equal(estado.acessos, 0);
  assert.equal(estado.gravacoes, 0);
  assert.equal(estado.logs, 0);
});

test('a sessão de revisão bloqueia gravações, notificações e ações fora da lista', () => {
  const { estado, post } = carregarBackend();
  const { sessionToken } = post('verificarUsuario', { idToken: 'identidade-ficticia' });
  for (const action of ['atualizarPreferenciaPaginaInicial', 'criarEvento', 'enviarNotificacaoTeste', 'acaoNova']) {
    assert.equal(post(action, { sessionToken }).codigo, 'REVISAO_SOMENTE_CONSULTA');
  }
  assert.equal(estado.gravacoes, 0);
  assert.equal(estado.logs, 0);
});

test('login comum continua aceitando o fluxo operacional, enquanto revisão exige proprietário ativo', () => {
  const { contexto, estado, post } = carregarBackend();
  estado.perfil = 'Administrador';
  assert.equal(post('verificarUsuario', { idToken: 'identidade-ficticia' }).codigo, 'SEM_PERMISSAO');
  assert.equal(estado.acessos, 0);
  assert.equal(estado.logs, 0);

  estado.audiencia = vm.runInContext('AUTH_CONFIG.GOOGLE_CLIENT_ID', contexto);
  const login = post('verificarUsuario', { idToken: 'identidade-ficticia' });
  assert.equal(login.somenteConsulta, false);
  assert.equal(post('atualizarPreferenciaPaginaInicial', { sessionToken: login.sessionToken }).ok, true);
  assert.equal(estado.acessos, 1);
  assert.equal(estado.gravacoes, 1);
});
