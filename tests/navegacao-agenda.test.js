const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function carregar(nome, contexto = {}) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(nome + '.js','utf8'), {window, ...contexto});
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
