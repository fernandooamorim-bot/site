// A aba guarda regras e encerramentos. Somente baixas entram no livro financeiro.
const categoriasBanda_ = ['Produção', 'Comercial', 'Manutenção e reposição', 'Equipamentos', 'Equipe e confraternização', 'Transporte', 'Outras despesas'];

function dataBanda_(data) {
  return Utilities.formatDate(data, 'America/Fortaleza', 'yyyy-MM-dd');
}

function validarDataBanda_(iso) {
  if (!/^(19|20)\d\d-\d\d-\d\d$/.test(iso) || dataBanda_(normalizarData(iso)) !== iso) throw new Error('Data inválida.');
  return iso;
}

function parcelaBanda_(regra, mes) {
  if (!regra || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return null;
  const inicio = regra.inicio.slice(0, 7);
  if (mes < inicio || (!regra.mensal && mes !== inicio) || (regra.fim && mes >= regra.fim)) return null;
  const ultimo = new Date(Number(mes.slice(0,4)), Number(mes.slice(5)), 0).getDate();
  const dia = Math.min(ultimo, Number(regra.inicio.slice(8)));
  return { ...regra, chave: regra.id + ':' + mes, vencimento: mes + '-' + String(dia).padStart(2,'0') };
}

function linhasBanda_(aba) {
  if (!aba || !aba.getLastRow()) return [];
  return aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getValues();
}

// DB embutia a competência. Um MOV nunca pode inferi-la pelo dia da baixa.
function chaveMovimentoBanda_(movimento, origem, competencia) {
  const id = String(movimento || '').trim();
  const antigo = /^DB-([a-f0-9-]{36}):(\d{4}-\d{2})$/.exec(id);
  const regra = String(origem || '').trim() || (antigo && antigo[1]);
  const mes = (competencia instanceof Date ? dataBanda_(competencia).slice(0,7)
    : String(competencia || '').trim()) || (antigo && antigo[2]);
  if ((!antigo && !/^MOV-\d{8}-\d{3,}$/.test(id)) ||
      !/^[a-f0-9-]{36}$/.test(regra) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ||
      (antigo && (regra !== antigo[1] || mes !== antigo[2]))) {
    throw new Error('Confira ID, origem e competência da despesa antes de continuar.');
  }
  return regra + ':' + mes;
}

function lerBanda_(movimentos) {
  const ss = SpreadsheetApp.getActive();
  const aba = ss.getSheetByName('DESPESAS_BANDA');
  const regras = new Map();
  const linhas = linhasBanda_(aba);
  if (linhas.length && linhas[0][1] !== 'REGRA_JSON') throw new Error('Estrutura de despesas incompatível.');
  linhas.slice(1).forEach(row => {
    if (!row[0]) return;
    const item = JSON.parse(row[1]);
    if (item.fim) regras.get(item.id).fim = item.fim;
    else regras.set(item.id, item);
  });
  const livro = ss.getSheetByName('MOVIMENTACOES_FINANCEIRAS');
  const dados = movimentos || linhasBanda_(livro);
  const colunas = dados[0] || [];
  const pagos = new Map();
  const origem = colunas.indexOf('ID_DESPESA_ORIGEM');
  const competencia = colunas.indexOf('COMPETENCIA_DESPESA');
  if ((competencia >= 0 && (origem < 0 || colunas.lastIndexOf('COMPETENCIA_DESPESA') !== competencia)) ||
      colunas.lastIndexOf('ID_DESPESA_ORIGEM') !== origem) throw new Error('Confira as colunas de identificação da despesa.');
  const categoria = colunas.indexOf('CATEGORIA_FINANCEIRA');
  const tipo = colunas.indexOf('TIPO_MOVIMENTACAO');
  const status = colunas.indexOf('STATUS');
  const id = colunas.indexOf('ID_MOVIMENTACAO');
  const data = colunas.indexOf('DATA_MOVIMENTACAO');
  const valor = colunas.indexOf('VALOR');
  const link = colunas.indexOf('LINK_COMPROVANTE');
  const fechamento = colunas.indexOf('INCLUIDO_EM_FECHAMENTO');
  if ([tipo,status,id,data,valor,link,fechamento].includes(-1)) throw new Error('Confira os cabeçalhos do livro financeiro.');
  for (const row of dados) {
    if (row[tipo] !== 'DESPESA_BANDA' || row[status] !== 'PROCESSADO') continue;
    const chave = chaveMovimentoBanda_(row[id], row[origem], row[competencia]);
    if (pagos.has(chave)) throw new Error('Há duas baixas para a mesma parcela da banda. Confira o livro financeiro.');
    pagos.set(chave, {
      ...(categoriasBanda_.includes(row[categoria]) ? {categoria:row[categoria]} : {}),
      valor:dashboardV2Numero_(row[valor]), pagamento: dataBanda_(normalizarData(row[data])), link: String(row[link] || ''), fechamento: String(row[fechamento] || '')
    });
  }
  return { ss, aba, regras, livro, dados, pagos };
}

// A comissão nasce no recebimento, mas a saída ocorre no fechamento.
function datasPagamentoComissoesBanda_(ss, comprovantes, fechamentos) {
  const linhas = fechamentos || linhasBanda_(ss.getSheetByName('FECHAMENTOS_COMISSAO'));
  const indice = dashboardV2Indice_(linhas[0]);
  const datas = new Map();
  for (const linha of linhas.slice(1)) {
    const id = linha[indice('ID_FECHAMENTO')];
    const data = dashboardV2Data_(linha[indice('DATA_GERACAO')]);
    if (!id || !data || linha[indice('STATUS')] !== 'CONFIRMADO') continue;
    datas.set(id, data);
    if (comprovantes) {
      comprovantes.set(id, String(linha[indice('LINK_COMPROVANTE_PAGAMENTO')] || ''));
    }
  }
  return datas;
}

// Classificação gerencial independente da frequência e da origem da baixa.
function despesaFixaBanda_(regra) {
  if (regra.mensal) return true;
  const beneficiario = dashboardV2TextoNormalizado_(regra.beneficiario);
  if (!/\bSUETONIO\b/.test(beneficiario)) return false;
  const descricao = dashboardV2TextoNormalizado_(regra.descricao);
  const importadoDoPdf = String(regra.origemImportacao || '').startsWith('PDF:');
  return Boolean(
    (regra.fechamento && descricao === 'AJUDA DE CUSTO') ||
    (importadoDoPdf && ['AJUDA DE CUSTO', 'AJUDA DE CUSTO · DESLOCAMENTO'].includes(descricao))
  );
}

// O fechamento e a lista de vencidas usam as mesmas competências e baixas.
function parcelasAbertasBanda_(base, hoje, vendedor) {
  const parcelas = [];
  for (const regra of base.regras.values()) {
    if (regra.fechamento || (vendedor && regra.vendedor !== vendedor)) continue;
    const inicio = regra.inicio.slice(0,7);
    const fim = regra.mensal ? hoje.slice(0,7) : inicio;
    for (let mes = inicio; mes <= fim;) {
      const item = parcelaBanda_(regra, mes);
      if (!item) break;
      if (!base.pagos.has(item.chave) && (vendedor || item.vencimento < hoje)) {
        const {chave, vencimento, descricao, valor, beneficiario, categoria, mensal} = item;
        parcelas.push({chave, vencimento, descricao, valor, beneficiario, categoria, mensal});
      }
      const ano = Number(mes.slice(0,4));
      const numero = Number(mes.slice(5));
      mes = numero === 12 ? (ano + 1) + '-01' : ano + '-' + String(numero + 1).padStart(2,'0');
    }
  }
  parcelas.sort((a,b) => a.vencimento.localeCompare(b.vencimento));
  return parcelas;
}

function parcelasPendentesVendedorBanda_(idVendedor) {
  exigirPerfilProprietario_();
  const vendedor = String(idVendedor || '').trim();
  if (!vendedor) throw new Error('Selecione um vendedor.');
  const parcelas = parcelasAbertasBanda_(lerBanda_(), dataBanda_(new Date()), vendedor);
  return {sucesso:true, parcelas};
}

function consultarVencidasBanda_() {
  exigirPerfilProprietario_();
  const hoje = dataBanda_(new Date());
  const itens = parcelasAbertasBanda_(lerBanda_(), hoje);
  return {sucesso:true, hoje, itens, categorias:categoriasBanda_};
}

function consultarBanda_(ano, dashboard) {
  exigirPerfilProprietario_();
  if (!/^(19|20)\d{2}$/.test(ano)) throw new Error('Ano inválido.');
  const base = lerBanda_();
  const itens = [];
  for (const regra of base.regras.values()) {
    for (let mes = 1; mes <= 12; mes++) {
      const parcela = parcelaBanda_(regra, ano + '-' + String(mes).padStart(2, '0'));
      if (parcela) itens.push({...parcela, ...base.pagos.get(parcela.chave)});
    }
  }
  // A baixa pode ter ocorrido no ano seguinte ao vencimento.
  for (const [chave, pago] of base.pagos) {
    const [id, mes] = chave.split(':');
    if (pago.pagamento.startsWith(ano) && !mes.startsWith(ano)) {
      const parcela = parcelaBanda_(base.regras.get(id), mes);
      if (parcela) itens.push({...parcela, ...pago});
    }
  }
  const datas = dashboard ? datasPagamentoComissoesBanda_(base.ss) : new Map();
  const fluxo = dashboardV2LivroInteligencia_(base.dados, Number(ano), datas).mensal;
  if (dashboard) {
    const anos = new Set([Number(ano)]);
    for (const regra of base.regras.values()) {
      const primeiro = Number(regra.inicio.slice(0,4));
      const ultimo = regra.mensal ? Number((regra.fim || dataBanda_(new Date())).slice(0,4)) : primeiro;
      for (let y = primeiro; y <= Math.max(primeiro,ultimo); y++) anos.add(y);
      if (regra.mensal && !regra.fim) anos.add(Number(ano) + 1);
    }
    const historico = {};
    for (const [chave, pago] of base.pagos) {
      const anoPago = Number(pago.pagamento.slice(0,4));
      anos.add(anoPago);
      const regra = base.regras.get(chave.split(':')[0]);
      if (!regra) continue;
      if (!historico[anoPago]) historico[anoPago] = {fixas:0, extras:0, investimentos:0};
      const campo = (pago.categoria || regra.categoria) === 'Equipamentos' ? 'investimentos' : despesaFixaBanda_(regra) ? 'fixas' : 'extras';
      const resumo = historico[anoPago];
      resumo[campo] = dashboardV2Dinheiro_(resumo[campo] + pago.valor);
    }
    return { sucesso:true, ano:Number(ano), anos:[...anos], fluxo,
      itens:itens.map(item => ({...item, despesaFixa:despesaFixaBanda_(item)})), historico };
  }
  return { sucesso:true, categorias:categoriasBanda_, itens, fluxo, hoje:dataBanda_(new Date()) };
}

function cadastrarBanda_(base, p) {
  if (!['0','1'].includes(p.mensal)) throw new Error('Frequência inválida.');
  const texto = valor => String(valor || '').trim().replace(/\s+/g,' ');
  const regra = {
    id: texto(p.operationKey), inicio: validarDataBanda_(p.inicio), mensal:p.mensal === '1',
    descricao:texto(p.descricao), categoria:texto(p.categoria), beneficiario:texto(p.beneficiario),
    vendedor:texto(p.vendedor), valor:Number(p.valor)
  };
  if (!/^[a-f0-9-]{36}$/.test(regra.id) || !categoriasBanda_.includes(regra.categoria) ||
      ![regra.descricao, regra.beneficiario].every(v => v && v.length <= 120 && !/^[=+@-]/.test(v)) ||
      !/^\d{1,9}(\.\d{1,2})?$/.test(p.valor) || !(regra.valor > 0)) throw new Error('Confira descrição, beneficiário, categoria e valor.');
  if (regra.vendedor) {
    const vendedor = buscarVendedor(regra.vendedor);
    if (!vendedor || !vendedor.nome) throw new Error('Vendedor inválido.');
    regra.beneficiario = vendedor.nome;
  }
  if (base.regras.has(regra.id)) {
    if (JSON.stringify(base.regras.get(regra.id)) !== JSON.stringify(regra)) throw new Error('Recarregue o cadastro antes de alterar.');
    return regra;
  }
  for (const anterior of base.regras.values()) {
    const mesmaPessoa = regra.vendedor ? anterior.vendedor === regra.vendedor :
      dashboardV2TextoNormalizado_(anterior.beneficiario) === dashboardV2TextoNormalizado_(regra.beneficiario);
    const mesmoItem = dashboardV2TextoNormalizado_(anterior.descricao) === dashboardV2TextoNormalizado_(regra.descricao);
    const mes = [anterior.inicio,regra.inicio].sort()[1].slice(0,7);
    if (mesmaPessoa && (mesmoItem || regra.vendedor) && (regra.mensal || anterior.mensal || regra.valor === anterior.valor) &&
        parcelaBanda_(regra,mes) && parcelaBanda_(anterior,mes)) throw new Error('Já existe despesa equivalente nesse período. Confira os lançamentos.');
  }
  gravarRegraBanda_(base, regra);
  return regra;
}

function gravarRegraBanda_(base, regra) {
  const aba = base.aba || base.ss.insertSheet('DESPESAS_BANDA');
  base.aba = aba;
  if (!aba.getLastRow()) aba.appendRow(['ID_REGISTRO','REGRA_JSON','RESPONSAVEL','REGISTRADO_EM']);
  appendRowComVerificacao_(aba,[regra.id,JSON.stringify(regra),resolverProcessadoPorFinanceiro_('DESPESA_BANDA'),new Date()],'DESPESAS_BANDA');
  base.regras.set(regra.id,regra);
}

function buscarParcelaBanda_(base, chave) {
  const [id, mes] = String(chave).split(':');
  const item = parcelaBanda_(base.regras.get(id),mes);
  if (!item || item.chave !== chave) throw new Error('Parcela indisponível.');
  return item;
}

function validarBaixaBanda_(data, link) {
  validarDataBanda_(data);
  if (data > dataBanda_(new Date())) throw new Error('A data de pagamento deve ser hoje ou anterior.');
  if (link && !/^https:\/\/[^\s<>"]{1,1024}$/i.test(link)) throw new Error('Informe um comprovante HTTPS válido.');
}

function pagarBanda_(base, item, data, link, fechamento) {
  if (base.pagos.has(item.chave)) throw new Error('Esta parcela já foi paga.');
  validarBaixaBanda_(data, link);
  const headers = base.dados[0];
  const usaMov = headers.includes('COMPETENCIA_DESPESA');
  // O lock de pagamento/fechamento envolve a reserva e o append. Ajustes por
  // estorno podem ter sido gravados depois da leitura inicial do fechamento.
  if (usaMov && !base.sequencias) {
    const n = base.livro.getLastRow();
    const idx = headers.indexOf('ID_MOVIMENTACAO');
    base.sequencias = n === base.dados.length ? sequenciasMovimento_(base.dados, idx)
      : sequenciasMovimento_(base.livro.getRange(1,idx+1,n,1).getValues(),0);
  }
  const idMov = usaMov ? reservarMovimento_(base.sequencias, data.replace(/-/g,''), 'MOV') : 'DB-' + item.chave;
  const movimento = {
    ID_MOVIMENTACAO:idMov, TIPO_MOVIMENTACAO:'DESPESA_BANDA', NATUREZA:'SAÍDA',
    DATA_MOVIMENTACAO:normalizarData(data), VALOR:item.valor, CONTRAPARTE:item.beneficiario,
    ID_CONTRAPARTE:item.vendedor, LINK_COMPROVANTE:link, OBSERVACOES:item.categoria + ' • ' + item.descricao,
    PROCESSADO_POR:resolverProcessadoPorFinanceiro_('DESPESA_BANDA'), TIMESTAMP:new Date(),
    INCLUIDO_EM_FECHAMENTO:fechamento, STATUS:'PROCESSADO'
  };
  if (Object.keys(movimento).some(k => !headers.includes(k))) throw new Error('Livro financeiro incompleto.');
  // Mantém a gravação legada apenas nos livros ainda sem competência.
  movimento.ORIGEM_FINANCEIRA = 'BANDA';
  movimento.CATEGORIA_FINANCEIRA = item.categoria;
  movimento.ID_DESPESA_ORIGEM = item.id;
  // Data real para ordenar e filtrar por mês no Sheets, sem conversão regional de texto.
  if (usaMov) movimento.COMPETENCIA_DESPESA = normalizarData(item.chave.split(':')[1] + '-01');
  appendRowComVerificacao_(base.livro, headers.map(k => movimento[k] || ''),'DESPESA_BANDA');
  base.pagos.set(item.chave,{pagamento:data,valor:item.valor,fechamento,link,categoria:item.categoria});
  bvObrigacaoInvalidarCachesFinanceiros_();
}

// O snapshot reserva a parcela mesmo se o Apps Script parar antes de escrever a baixa.
function fechamentoBanda_(base, chave) {
  const linhas = linhasBanda_(base.ss.getSheetByName('FECHAMENTOS_COMISSAO'));
  if (!linhas.length) return null;
  const indice = linhas[0].indexOf('SNAPSHOT_FECHAMENTO');
  if (indice < 0) throw new Error('Confira a estrutura dos fechamentos.');
  for (const row of linhas) {
    if (!String(row[indice]).includes(chave)) continue;
    const snapshot = JSON.parse(row[indice]);
    if (snapshot.parcelaBanda === chave || (snapshot.adicionaisBanda || []).some(a => a.id + ':' + a.inicio.slice(0,7) === chave)) return snapshot;
  }
  return null;
}

function alterarBanda_(p) {
  exigirPerfilProprietario_();
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const base = lerBanda_();
    if (p.operacao === 'criar') cadastrarBanda_(base,p);
    else if (p.operacao === 'criarPaga') {
      if (p.mensal !== '0') throw new Error('Use Já paguei somente para despesas avulsas.');
      const link = String(p.link || '').trim();
      validarBaixaBanda_(p.data, link);
      // A mesma chave retoma a baixa se o cadastro foi gravado antes de uma falha.
      const regra = cadastrarBanda_(base, p);
      const item = parcelaBanda_(regra, regra.inicio.slice(0,7));
      const pago = base.pagos.get(item.chave);
      if (pago) {
        if (pago.fechamento || pago.pagamento !== p.data || pago.link !== link) {
          throw new Error('Esta parcela já foi paga. Confira os dados do pagamento.');
        }
      } else {
        if (item.vendedor && fechamentoBanda_(base,item.chave)) throw new Error('Parcela vinculada a um fechamento.');
        pagarBanda_(base,item,p.data,link,'');
      }
    }
    else {
      const item = buscarParcelaBanda_(base,p.chave);
      const pago = base.pagos.get(item.chave);
      const snapshot = item.vendedor && fechamentoBanda_(base,item.chave);
      if (p.operacao === 'encerrar') {
        if (snapshot || [...base.pagos.keys()].some(k => k.startsWith(item.id + ':') && k >= item.chave)) throw new Error('Há pagamentos nesse período.');
        const fim = item.vencimento.slice(0,7);
        appendRowComVerificacao_(base.aba,[Utilities.getUuid(),JSON.stringify({id:item.id,fim}),resolverProcessadoPorFinanceiro_('ENCERRAR_DESPESA'),new Date()],'ENCERRAR_DESPESA');
      } else if (p.operacao === 'pagar') {
        if (!pago && snapshot) pagarBanda_(base,item,dataBanda_(new Date(snapshot.dataFechamento)),snapshot.linkComprovante,snapshot.idFechamento);
        else if (!pago) pagarBanda_(base,item,p.data,String(p.link || '').trim(),'');
        else if (pago.pagamento !== p.data || pago.link !== (p.link || '')) throw new Error('Esta parcela já foi paga.');
      } else throw new Error('Operação inválida.');
    }
    return {sucesso:true};
  } finally {
    lock.releaseLock();
  }
}

function prepararFechamentoBanda_(vendedor, chave, ajustes, movimentos, credito) {
  if (!chave && !(credito > 0) && !ajustes.some(a => a.tipo === 'CREDITO')) return null;
  const base = lerBanda_(movimentos);
  const mesAtual = dataBanda_(new Date()).slice(0,7);
  const vinculadas = [...base.regras.values()].filter(r => r.vendedor === String(vendedor) && parcelaBanda_(r,mesAtual));
  const creditos = ajustes.length ? ajustes.filter(a => a.tipo === 'CREDITO').map(a => a.valor) : chave ? [] : [Number(credito)];
  if (vinculadas.some(r => creditos.includes(r.valor))) {
    throw new Error('Crédito igual à despesa vinculada. Use a parcela da banda ou confira a baixa já realizada.');
  }
  if (!chave) return {base};
  exigirPerfilProprietario_();
  const item = buscarParcelaBanda_(base,chave);
  if (!item.vendedor || item.vendedor !== String(vendedor) || base.pagos.has(chave) || fechamentoBanda_(base,chave)) {
    throw new Error('Despesa já utilizada ou vendedor divergente.');
  }
  if (creditos.includes(item.valor)) throw new Error('Remova o crédito repetido antes de incluir esta parcela.');
  ajustes.push({tipo:'CREDITO',valor:item.valor,descricao:item.descricao + ' • ' + item.vencimento.slice(0,7)});
  return {base,item};
}

// O fechamento é a origem. A segunda via do PDF nunca executa estas gravações.
function adicionaisFechamentoBanda_(vinculo, ajustes, vendedor, nome, data, fechamento, credito) {
  if (!vinculo) return [];
  // A parcela selecionada é o último ajuste incluído por prepararFechamentoBanda_.
  const manuais = vinculo.item ? ajustes.slice(0,-1) : ajustes;
  const adicionais = manuais.filter(a => a.tipo === 'CREDITO');
  if (!ajustes.length && credito > 0) adicionais.push({valor:credito});
  const vistos = new Set();
  return adicionais.map(a => {
    const descricao = String(a.descricao || '').trim() || 'Crédito no fechamento';
    const valor = Number(a.valor);
    const chave = dashboardV2TextoNormalizado_(descricao) + ':' + valor;
    if (!Number.isFinite(valor) || valor <= 0 || valor > 999999999.99 || descricao.length > 120) {
      throw new Error('Confira valor e descrição do crédito (até 120 caracteres).');
    }
    if (vistos.has(chave)) throw new Error('Crédito repetido neste fechamento. Confira os adicionais.');
    vistos.add(chave);
    return {id:Utilities.getUuid(),inicio:data,mensal:false,descricao,categoria:'Comercial',
      beneficiario:nome,vendedor:String(vendedor),valor,fechamento};
  });
}

function baixarAdicionaisBanda_(base, adicionais, link) {
  for (const regra of adicionais) {
    const item = parcelaBanda_(regra,regra.inicio.slice(0,7));
    if (base.pagos.has(item.chave)) continue;
    if (!base.regras.has(regra.id)) gravarRegraBanda_(base,regra);
    pagarBanda_(base,item,regra.inicio,link,regra.fechamento);
  }
}
