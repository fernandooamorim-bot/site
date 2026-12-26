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
        const link = html.match(/href="([^"]*dashboard-gestao.html)"/)[1];
        assert.equal(new URL(link, base + arquivo).href, base + 'dashboard-gestao.html');
      }
    }
  }
});
