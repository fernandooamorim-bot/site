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

test('sete dias incluem hoje e bloqueios em curso, inclusive na troca de ano', () => {
  const {AgendaFiltros:f} = carregar('agenda-filtros');
  const hoje = new Date(2026,11,31);
  const parse = dia => dia && new Date(dia + 'T12:00:00');
  const semana = f.periodo('proximos7',hoje);
  assert.ok(f.intervalo({data:'2027-01-06'},...semana,parse));
  assert.ok(!f.intervalo({data:'2027-01-07'},...semana,parse));
  const bloqueio = {data:'2026-12-29',dataFim:'2027-01-01'};
  assert.ok(f.intervalo(bloqueio,...f.periodo('hoje',hoje),parse));
  assert.ok(f.intervalo(bloqueio,...f.periodo('ano_2027',hoje),parse));
  assert.ok(f.intervalo(bloqueio,hoje,hoje,parse));
  assert.equal(f.inicioHistorico({AGENDA_PASSADO_DIAS_BOOT:0},hoje).getTime(),hoje.getTime());
  assert.equal(f.inicioHistorico({},hoje).getTime(),new Date(2026,9,2).getTime());
});

test('busca tolera acentos e espaços e consulta antiga pede somente a data selecionada', async () => {
  const {AgendaFiltros:f} = carregar('agenda-filtros');
  const item = {id:'TST-001',contratante:'João   André',local:'Taíba'};
  assert.ok(f.pesquisar(item,f.normalizar('joao andre')));
  assert.ok(f.pesquisar(item,f.normalizar('TAIBA')));
  assert.ok(f.pesquisar(item,f.normalizar('tst-001')));
  let chamadas = 0;
  const registros = await f.consultarDia('2025-11-01',async (acao,params)=>{
    chamadas++;
    assert.equal(acao,'buscarEventosPorData');
    assert.equal(params.data,'2025-11-01');
    return [{id:'TST-001',tipoRegistro:'Evento',nomeContratante:'Teste',nomeLocal:'Local'}];
  });
  assert.equal(chamadas,1);
  assert.equal(registros[0].contratante,'Teste');
  assert.equal(registros[0].local,'Local');
  assert.equal(registros[0].valor,undefined);
  assert.equal(registros[0].consultaHistorica,true);
  await assert.rejects(f.consultarDia('2025-11-01',async()=>({ok:false})));
});
