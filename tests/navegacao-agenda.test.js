const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
