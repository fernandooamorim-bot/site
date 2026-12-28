const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('a formação da agenda segue a sessão mesmo com perfil antigo no navegador', () => {
  const html = fs.readFileSync('dashboard-gestao.html', 'utf8');
  const auth = fs.readFileSync('auth.js', 'utf8');
  for (const perfil of ['Sócio', 'Admin', 'Administrador', 'Proprietário', 'Músico', 'Produção']) {
    const visible = {};
    const ctx = vm.createContext({
      window: {}, usuarioAtual: {perfil}, dashboardData: {vendedorVinculado: true},
      localStorage: {getItem: () => 'Proprietário'},
      document: {body: {classList: {toggle() {}}}, getElementById: id => ({classList: {toggle: (_, hide) => visible[id] = !hide}})}
    });
    vm.runInContext(auth, ctx);
    ctx.Auth = ctx.window.Auth;
    vm.runInContext(html.slice(html.indexOf('function perfilNormalizado()'), html.indexOf('function fmt(v)')) +
      html.slice(html.indexOf('function aplicarLayoutPorPerfil()'), html.indexOf('function cacheKeyTicket(')) +
      'aplicarLayoutPorPerfil()', ctx);
    const comercial = ['Sócio', 'Admin', 'Administrador'].includes(perfil);
    assert.equal(visible.cardFormacaoAgendaFutura, comercial || perfil === 'Proprietário');
    assert.equal(visible.planejamentoFuturoLabel, visible.cardFormacaoAgendaFutura);
    assert.equal(visible.cardAuditoriaComercial, comercial);
    assert.equal(visible.visaoComercialMensal, comercial);
    assert.equal(visible.cardMargemSegmento, perfil === 'Proprietário');
    assert.equal(visible.cardResultadoMensal, !comercial);
    assert.equal(visible.configMetaAnual, perfil === 'Proprietário');
    assert.equal(visible.gestaoBanda, perfil === 'Proprietário');
  }
});
