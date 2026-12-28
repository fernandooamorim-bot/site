const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('api-auth.js', 'utf8'), ctx);

test('os três nomes têm uma única regra e acesso à formação da agenda', () => {
  for (const perfil of ['Sócio', 'Admin', 'Administrador']) {
    const user = { PERFIL: perfil, STATUS: 'Ativo' };
    ctx.getUsuarioAtual = () => user;
    assert.equal(ctx.perfilCanonico_(perfil), 'Administrador');
    assert.equal(ctx.exigirPerfilProprietarioOuAdministrador_(), user);
    assert.equal(ctx.requirePermission(user, 'eventos:registrarSaidaBV'), true);
    assert.throws(() => ctx.requirePermission(user, 'comissao:fechar'), /FORBIDDEN_ACTION/);
    assert.throws(() => ctx.exigirPerfilProprietario_(), /FORBIDDEN_ACTION/);
  }
  assert.deepEqual(vm.runInContext("Object.keys(ACL).filter(p => /^(Admin|Sócio)/.test(p))", ctx).join(), 'Administrador');
});

test('sessões antigas continuam válidas apenas para o mesmo perfil e versão', () => {
  const user = { PERFIL: 'Administrador', VERSAO_SESSAO: 4 };
  for (const p of ['Sócio', 'Admin', 'Administrador']) {
    ctx.validarVinculoSessaoUsuario_({p, v: 4}, user);
  }
  assert.throws(() => ctx.validarVinculoSessaoUsuario_({p: 'Proprietário', v: 4}, user), /SESSION_PROFILE_CHANGED/);
  assert.throws(() => ctx.validarVinculoSessaoUsuario_({p: 'Sócio', v: 3}, user), /SESSION_REVOKED/);
  for (const perfil of ['Músico', 'Produção', 'Desconhecido']) {
    ctx.getUsuarioAtual = () => ({PERFIL: perfil});
    assert.throws(() => ctx.exigirPerfilProprietarioOuAdministrador_(), /FORBIDDEN_ACTION/);
  }
});
