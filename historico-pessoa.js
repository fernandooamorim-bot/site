// A consulta e a emissão usam o mesmo recorte do livro. O PDF é entregue em memória.
function consultarHistoricoPessoa_(params, email) {
  exigirPerfilProprietario_();
  const inicio = validarDataBanda_(String(params.inicio || ''));
  const fim = validarDataBanda_(String(params.fim || ''));
  const base = String(params.base || '');
  if (inicio > fim || !['movimento', 'evento'].includes(base)) throw new Error('Período inválido.');
  const periodo = {inicio, fim, base};
  const ano = Number(inicio.slice(0, 4));
  const anoEncerrado = inicio === ano + '-01-01' && fim === ano + '-12-31' && ano < new Date().getFullYear();
  const ss = SpreadsheetApp.getActive();
  const eventos = linhasBanda_(ss.getSheetByName('EVENTOS'));
  const livro = linhasBanda_(ss.getSheetByName('MOVIMENTACOES_FINANCEIRAS'));
  const fechamentos = linhasBanda_(ss.getSheetByName('FECHAMENTOS_COMISSAO'));
  const comprovantes = new Map();
  const datas = datasPagamentoComissoesBanda_(ss, comprovantes, fechamentos);
  const historico = montarHistoricoFinanceiro_(eventos, livro, datas, comprovantes, inicio.slice(0, 4), base, periodo);
  let folhas = [];
  let folhasDisponiveis = false;
  if (typeof agendaEhHomologacao_ !== 'function' || !agendaEhHomologacao_()) {
    try {
      folhas = listarFolhasCustoAprovadasParaPagamento({}, email, livro, eventos).folhas;
      folhasDisponiveis = true;
    } catch (_) {
      // A indisponibilidade do utilitário externo não impede a consulta dos pagamentos.
    }
  }
  const vinculos = new Map();
  if (historico.itens.some(i => i.categoria === 'banda' && !i.idPessoa && i.origem)) {
    const regras = linhasBanda_(ss.getSheetByName('DESPESAS_BANDA'));
    for (const linha of regras.slice(1)) {
      if (!linha[0] || !linha[1]) continue;
      const regra = JSON.parse(linha[1]);
      if (regra.id === linha[0] && !regra.vendedor && regra.integrante?.id && regra.integrante.nome) {
        vinculos.set(regra.id, regra.integrante);
      }
    }
  }
  const pessoas = montarHistoricoPessoas_(periodo, historico.itens, fechamentos, datas, comprovantes, folhas, vinculos, anoEncerrado);
  const avisos = [];
  if (!folhasDisponiveis) avisos.push('Detalhes da Folha de Custos indisponíveis nesta consulta.');
  if (historico.semData || historico.semValor) avisos.push('Há lançamentos sem data ou valor válido fora da consulta.');
  if (params.pdf === '1') {
    const pessoa = pessoas.find(p => p.chave === params.chave);
    if (!pessoa || pessoa.revisao !== params.revisao) return {sucesso:false, atualizar:true};
    return {sucesso:true, pdf: gerarPdfHistoricoPessoa_(pessoa, periodo)};
  }
  return {sucesso:true, pessoas, avisos};
}

// Um nome sem código só herda a identidade quando existe uma correspondência única.
function indiceIntegrantesHistorico_(folhas, vinculos) {
  const porNome = new Map();
  const porId = new Map();
  function registrar(item) {
    const id = String(item.id || '').trim();
    const nome = String(item.nome || '').trim();
    if (!id || !nome) return;
    const chave = dashboardV2ChavePessoa_('', nome);
    if (!porNome.has(chave)) porNome.set(chave, new Set());
    porNome.get(chave).add(id);
    if (!porId.has(id)) porId.set(id, new Map());
    porId.get(id).set(chave, nome);
  }
  for (const folha of folhas) {
    for (const item of normalizarItensAnaliseFolha_(folha.musicos)) registrar(item);
  }
  for (const item of vinculos.values()) registrar(item);
  return {porNome, porId};
}

function naturezaDespesaPessoa_(descricao) {
  const titulo = String(descricao || '').split('•')[0].trim();
  const tipo = dashboardV2TextoNormalizado_(titulo);
  if (/^AJUDA DE CUSTO\b/.test(tipo)) return 'Ajuda de custo';
  if (/^(BONUS|BONIFICACAO)\b/.test(tipo)) return 'Bônus';
  return titulo || 'Despesas da banda';
}

function montarHistoricoPessoas_(periodo, itens, fechamentos, datas, comprovantes, folhas, vinculos = new Map(), anoEncerrado = false) {
  const integrantes = indiceIntegrantesHistorico_(folhas, vinculos);
  const pessoas = new Map();
  const vistos = new Set();
  const porEvento = periodo.base === 'evento';
  const centavos = valor => Math.round(valor * 100);
  const emPeriodo = data => data && data >= periodo.inicio && data <= periodo.fim;

  function adicionar(perfil, id, nome, grupo, item) {
    let pessoa = String(nome || '').trim();
    let identificador = String(id || '').trim();
    let nomeNoCodigo = '';
    if (perfil === 'Integrante') {
      const chaveNome = dashboardV2ChavePessoa_('', pessoa);
      const ids = integrantes.porNome.get(chaveNome);
      if (!identificador && ids?.size === 1) identificador = ids.values().next().value;
      const nomes = integrantes.porId.get(identificador);
      // Algumas folhas reutilizam o código da função para músicos diferentes.
      if (nomes?.size > 1) nomeNoCodigo = ':' + chaveNome;
      pessoa = nomes?.get(chaveNome) || pessoa;
    }
    if (!pessoa && !identificador) return;
    const chave = perfil + ':' + dashboardV2ChavePessoa_(identificador, pessoa) + nomeNoCodigo;
    if (!pessoas.has(chave)) {
      pessoas.set(chave, {chave, nome:pessoa || identificador, perfil, id:identificador, grupos:[]});
    }
    const grupos = pessoas.get(chave).grupos;
    let secao = grupos.find(g => g.titulo === grupo && g.categoria === item.categoria);
    if (!secao) {
      secao = {titulo:grupo, categoria:item.categoria, itens:[], total:0};
      grupos.push(secao);
    }
    secao.itens.push(item);
    secao.total += centavos(item.valor);
  }

  for (const item of itens) {
    const {categoria, idPessoa, pessoa, id, valor, fechamento, evento, dataEvento, comprovante} = item;
    if (!['comissao', 'banda', 'bv'].includes(categoria) || !id || vistos.has(id) || valor <= 0) continue;
    if (!idPessoa && !pessoa) continue;
    vistos.add(id);
    const integrante = categoria === 'banda' && !idPessoa && vinculos.get(item.origem);
    const perfil = integrante ? 'Integrante' : categoria === 'bv' ? 'Parceiro' :
      (idPessoa || categoria === 'comissao' ? 'Vendedor' : 'Beneficiário');
    const grupo = categoria === 'banda' ? naturezaDespesaPessoa_(item.detalhe) :
      (categoria === 'comissao' ? 'Comissões pagas' : 'BV pago');
    const descricao = categoria === 'banda' ? item.detalhe || 'Pagamento adicional' : evento || item.idEvento;
    const detalhes = [];
    if (fechamento) detalhes.push('Fechamento ' + fechamento);
    if (item.dataOriginal) detalhes.push('Data do lançamento · sem confirmação da data do pagamento');
    if (item.statusEvento === 'CANCELADO') detalhes.push('Evento cancelado');
    // A ausência da data de fechamento só afeta a referência de pagamento.
    const outraData = porEvento ? (item.dataOriginal ? '' : item.data) : dataEvento;
    if (outraData) {
      const rotulo = porEvento ? 'Pagamento' : 'Evento';
      detalhes.push(rotulo + ' · ' + outraData.split('-').reverse().join('/'));
    }
    adicionar(perfil, integrante?.id || idPessoa, integrante?.nome || pessoa, grupo, {
      data:porEvento ? dataEvento : item.data, valor, descricao, detalhes, id, comprovante,
      anoRelacionado: outraData ? outraData.slice(0, 4) : '',
      categoria, dataOriginal:item.dataOriginal
    });
  }

  if (!porEvento) {
    const f = dashboardV2Indice_(fechamentos[0]);
    const ids = new Set();
    for (const linha of fechamentos.slice(1)) {
      const id = String(linha[f('ID_FECHAMENTO')] || '').trim();
      const vendedor = String(linha[f('ID_VENDEDOR')] || '').trim();
      const data = datas.get(id);
      const valor = normalizarNumeroEntrada_(linha[f('VALOR_FINAL')], {allowNegative:true});
      if (!vendedor || !data || !emPeriodo(dataBanda_(data)) || ids.has(id) || valor === null ||
          linha[f('STATUS')] !== 'CONFIRMADO') continue;
      ids.add(id);
      const link = comprovantes.get(id) || '';
      adicionar('Vendedor', vendedor, linha[f('NOME_VENDEDOR')], 'Líquido dos fechamentos', {
        data:dataBanda_(data), valor, id, categoria:'fechamento', descricao:'Fechamento ' + id,
        detalhes:detalhesFechamentoPessoa_(linha, f),
        comprovante:/^https:\/\/[^\s<>"']+$/.test(link) ? link : ''
      });
    }
  }

  // A folha comprova o custo aprovado por evento. A baixa é coletiva.
  const folhasVistas = new Set();
  for (const folha of folhas) {
    const data = normalizarDataChaveAnaliseFolha_(folha.data);
    if (!emPeriodo(data) || folhasVistas.has(folha.id)) continue;
    folhasVistas.add(folha.id);
    for (const integrante of normalizarItensAnaliseFolha_(folha.musicos)) {
      const valor = valorIntegranteAnaliseFolha_(integrante);
      if (!Number.isFinite(valor) || valor <= 0) continue;
      adicionar('Integrante', integrante.id, integrante.nome, 'Apurado na folha', {
        data, valor:centavos(valor) / 100, id:folha.id, categoria:'folha', descricao:folha.nomeEvento || folha.idEvento,
        detalhes:integrante.funcao ? [String(integrante.funcao)] : [], comprovante:''
      });
    }
  }

  return Array.from(pessoas.values()).map(pessoa => {
    const meses = Array(12).fill(0);
    let ganhos = 0;
    let semFechamento = 0;
    for (const grupo of pessoa.grupos) {
      if (grupo.categoria !== 'fechamento') {
        ganhos += grupo.total;
        for (const item of grupo.itens) {
          meses[Number(item.data.slice(5, 7)) - 1] += centavos(item.valor);
          if (item.dataOriginal) semFechamento += centavos(item.valor);
        }
      }
      grupo.total /= 100;
      grupo.itens.sort((a,b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id));
    }
    if (pessoa.perfil === 'Vendedor' && pessoa.grupos.some(g => g.categoria !== 'fechamento')) {
      pessoa.ganhos = ganhos / 100;
    }
    if (semFechamento) pessoa.semFechamento = semFechamento / 100;
    if (anoEncerrado && ganhos && ['Vendedor','Integrante'].includes(pessoa.perfil)) {
      const maior = Math.max(...meses);
      pessoa.estatisticas = {
        media:Math.round(ganhos / 12) / 100,
        maior:maior / 100,
        meses:meses.map((v,i) => v === maior ? i+1 : 0).filter(Boolean)
      };
    }
    const comissoes = pessoa.grupos.find(g => g.categoria === 'comissao');
    if (comissoes) {
      const totais = new Map();
      for (const item of comissoes.itens) {
        const ano = item.anoRelacionado || (porEvento ? 'Sem data de pagamento' : 'Sem data do evento');
        totais.set(ano, (totais.get(ano) || 0) + centavos(item.valor));
      }
      // Se o ano é o mesmo para todas as comissões, o subtotal já aparece no grupo.
      if (totais.size > 1 || !totais.has(periodo.inicio.slice(0, 4))) {
        pessoa.anos = Array.from(totais, ([ano, total]) => ({ano, valor:total / 100}))
          .sort((a,b) => a.ano.localeCompare(b.ano));
      }
    }
    pessoa.revisao = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify([periodo, pessoa]), Utilities.Charset.UTF_8));
    return pessoa;
  }).sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.chave.localeCompare(b.chave));
}

function detalhesFechamentoPessoa_(linha, f) {
  const detalhes = [];
  for (const [campo, rotulo] of [['TOTAL_COMISSAO','Comissões'], ['AJUSTE_CREDITO','Créditos'], ['AJUSTE_DEBITO','Descontos']]) {
    const valor = normalizarNumeroEntrada_(linha[f(campo)], {allowNegative:true});
    if (valor) detalhes.push(rotulo + ' · ' + formatarMoedaRelatorio_(valor));
  }
  let snapshot;
  try { snapshot = JSON.parse(String(linha[f('SNAPSHOT_FECHAMENTO')] || '{}')); } catch (_) { return detalhes; }
  if (!Array.isArray(snapshot?.ajustesDetalhados)) return detalhes;
  for (const ajuste of snapshot.ajustesDetalhados) {
    if (ajuste?.tipo !== 'DEBITO' || !ajuste.descricao || !Number.isFinite(Number(ajuste.valor))) continue;
    detalhes.push(String(ajuste.descricao) + ' · ' + formatarMoedaRelatorio_(ajuste.valor));
  }
  return detalhes;
}

function gerarPdfHistoricoPessoa_(pessoa, periodo) {
  const texto = escaparAtributoRelatorio_;
  const moeda = formatarMoedaRelatorio_;
  const data = iso => iso.split('-').reverse().join('/');
  const referencia = periodo.base === 'evento' ? 'Data do evento' : 'Data do pagamento';
  const meses = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const secoes = pessoa.grupos.map(grupo => {
    const nota = grupo.categoria === 'folha'
      ? 'Valores por data do evento. A folha registra o custo individual e a baixa coletiva.'
      : grupo.categoria === 'fechamento'
        ? 'Fechamentos confirmados no período, após créditos e descontos. Valor de conferência, fora da soma dos ganhos.' : '';
    const linhas = grupo.itens.map(item => `<tr>
      <td>${data(item.data)}</td>
      <td>${texto(item.descricao)}<div>${item.detalhes.map(texto).join(' · ')}</div></td>
      <td class="valor">${moeda(item.valor)}</td>
    </tr>`).join('');
    return `<h2>${texto(grupo.titulo)} · ${moeda(grupo.total)}</h2>
      <p>${nota}</p><table>${linhas}</table>`;
  }).join('');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <style>
      @page { size:A4; margin:18mm }
      body { font:11pt Arial,sans-serif; color:#1b3453; overflow-wrap:break-word }
      h1 { font-size:20pt; margin:10pt 0 5pt }
      h2 { font-size:13pt; margin:20pt 0 6pt; page-break-after:avoid }
      p, td div { font-size:9pt; color:#52667f; margin:4pt 0 }
      table { width:100%; border-collapse:collapse; font-size:10pt }
      tr { page-break-inside:avoid }
      td { border-top:1px solid #dce5ef; padding:8pt 4pt; vertical-align:top }
      td:first-child, .valor { white-space:nowrap }
      .valor { text-align:right; font-weight:bold }
      .total { background:#eaf3fc; padding:12pt; font-size:14pt; margin-top:18pt }
    </style></head><body>
    <strong>FA Produções · Relatório individual</strong>
    <h1>${texto(pessoa.nome)}</h1>
    <p>${texto(pessoa.perfil)} · ${data(periodo.inicio)} a ${data(periodo.fim)} · ${referencia}</p>
    ${!pessoa.id ? '<p>Identificação pelo nome informado nos lançamentos.</p>' : ''}
    ${pessoa.ganhos != null ? `<div class="total">Total de ganhos · <b>${moeda(pessoa.ganhos)}</b></div>` : ''}
    ${pessoa.estatisticas ? `<p>${pessoa.perfil === 'Integrante' ? 'Média mensal apurada' : 'Média mensal de ganhos'} ·
      ${moeda(pessoa.estatisticas.media)} · 12 meses &nbsp; | &nbsp;
      Maior valor mensal · ${pessoa.estatisticas.meses.map(m => meses[m-1]).join(', ')} ·
      ${moeda(pessoa.estatisticas.maior)}</p>` : ''}
    ${pessoa.semFechamento ? `<p>Comissões pela data do lançamento, sem confirmação da data do pagamento · ${moeda(pessoa.semFechamento)}</p>` : ''}
    ${pessoa.anos ? `<p>Comissões por ano ${periodo.base === 'evento' ? 'do pagamento' : 'do evento'} ·
      ${pessoa.anos.map(a => texto(a.ano) + ' · ' + moeda(a.valor)).join(' &nbsp; | &nbsp; ')}</p>` : ''}
    ${periodo.base === 'evento'
      ? '<p>Eventos do período, inclusive com lançamentos em outro ano. Despesas avulsas e fechamentos ficam fora desta consulta.</p>'
      : '<p>Comissões pela data do fechamento e despesas pela data da baixa. As folhas seguem a data do evento.</p>'}
    ${secoes}
    </body></html>`;
  const pdf = Utilities.newBlob(html, 'text/html', 'relatorio.html').getAs('application/pdf');
  return Utilities.base64Encode(pdf.getBytes());
}
