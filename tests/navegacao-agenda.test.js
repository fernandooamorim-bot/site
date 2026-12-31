const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('os dois dashboards voltam ao menu no mesmo diretório da Agenda', () => {
  for (const arquivo of ['dashboard-gestao.html', 'dashboard-v2.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
    const links = [...html.matchAll(/href="([^"]+\?menu=1)"/g)];
    assert.ok(links.length);
    for (const base of ['https://agenda.fernandoamorim.com.br/', 'https://fernandoamorim.com.br/sistemas/agenda/']) {
      for (const [, link] of links) assert.equal(new URL(link, base + arquivo).href, base + '?menu=1');
      if (arquivo === 'dashboard-v2.html') {
        const link = html.match(/href="([^"]*dashboard-gestao)"/)[1];
        assert.equal(new URL(link, base + arquivo).href, base + 'dashboard-gestao');
      }
    }
  }
});

test('atalhos internos mantêm o diretório da Agenda em todos os módulos', () => {
  const raiz = path.join(__dirname,'..');
  const base = 'https://fernandoamorim.com.br/sistemas/agenda/';
  for (const arquivo of fs.readdirSync(raiz).filter(a => a.endsWith('.html') && !/backup|demo/.test(a))) {
    const html = fs.readFileSync(path.join(raiz,arquivo),'utf8');
    for (const [,link] of html.matchAll(/<a\b[^>]*?\bhref=["']([^"']+)["']/gi)) {
      if (!/^(?:\.\/|\/)?(?:[\w-]+(?:\.html)?(?:$|\?)|\?menu=1)/.test(link)) continue;
      assert.ok(link.startsWith('./'), arquivo + ' ' + link);
      assert.ok(new URL(link,base+arquivo).href.startsWith(base), arquivo);
    }
  }
});

function carregar(nome, contexto = {}) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', nome + '.js'),'utf8'), {window, ...contexto});
  return window;
}

test('atalhos respeitam perfil e o calendário inclui a virada de ano', () => {
  const {FaNav} = carregar('navegacao-fa', {
    location:{pathname:'/agenda.html'}, document:{addEventListener(){}}
  });
  for (const perfil of ['musico','producao','administrador','proprietario']) {
    assert.equal(FaNav.permitido('gestor',perfil), ['administrador','proprietario'].includes(perfil));
    assert.equal(FaNav.permitido('proprietario',perfil), perfil === 'proprietario');
  }
  const {AgendaCalendario:cal} = carregar('agenda-calendario');
  const evento = {data:'2026-12-31',dataFim:'2027-01-01'};
  const parse = dia => dia && new Date(dia + 'T12:00:00');
  assert.ok(cal.incluiDia(evento,'2027-01-01',parse));
  assert.ok(!cal.incluiDia(evento,'2027-01-02',parse));
  assert.equal(cal.limites('musico',parse(evento.data)).max,'2027-01-31');
  assert.equal(cal.limites('producao',parse(evento.data)).min, evento.data);
});

test('puxar só atualiza no topo do aplicativo instalado e uma vez por gesto', () => {
  for (const instalado of [false,true]) {
    const gestos = {};
    let chamadas = 0;
    const document = {
      documentElement:{classList:{add(){}}},
      querySelectorAll:()=>[], getElementById:()=>({style:{setProperty(){}}}),
      addEventListener:(tipo,fn)=>{ gestos[tipo] = fn; }
    };
    const {AgendaControles} = carregar('agenda-controles',{
      document, navigator:{}, scrollY:0, matchMedia:()=>({matches:instalado})
    });
    AgendaControles.iniciar(()=>{ chamadas++; });
    const toque = (clientY,clientX=0) => ({touches:[{clientY,clientX}],target:{closest:()=>null}});
    for (const gesto of [toque(22),toque(90,110),toque(90)]) {
      gestos.touchstart?.(toque(0));
      gestos.touchmove?.(gesto);
      gestos.touchend?.();
    }
    assert.equal(chamadas,instalado ? 1 : 0);
  }
});
