const ComprovantePix = (() => {
  const el = id => document.getElementById(id);
  let consulta = null;
  let carregamentoOcr;

  function limpar() {
    const anterior = consulta;
    consulta = null;
    anterior?.cancelar?.();
    if (!el('leituraPix')) return;
    el('leituraPix').hidden = true;
    el('resultadoLeituraPix').textContent = '';
    el('usarDataPix').hidden = true;
  }

  function iniciar() {
    limpar();
    el('forma').addEventListener('change', limpar);
    el('usarDataPix').addEventListener('click', () => {
      if (!consulta?.data || !consulta.enviado) return;
      RecebimentoManual.usarData(consulta.data);
      limpar();
    });
  }

  function dataPix(texto, hoje) {
    const base = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!/\bpix\b/.test(base) || /\b(?:agend\w*|programad\w*|pendente|cancelad\w*|estorn\w*|falhou|recusad\w*|devolu\w*|nao (?:realizad|efetivad|concluid)\w*)\b/.test(base)) return '';
    if (!/\b(?:realizad[oa]|efetivad[oa]|concluid[oa]|enviad[oa]|recebid[oa]|pago|paga|sucesso|data d[ao] (?:pagamento|transferencia|transacao|efetivacao|operacao))\b/.test(base)) return '';
    const meses = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
    const datas = new Set();
    const padrao = /\b(\d{1,2})(?:\s*[.\/-]\s*|\s+(?:de\s+)?)(\d{1,2}|[a-z]{3,9})(?:\s*[.\/-]\s*|\s+(?:de\s+)?)(20\d{2})\b/g;
    for (const [, dia, mes, ano] of base.matchAll(padrao)) {
      const numero = Number(mes) || meses.indexOf(mes.slice(0, 3)) + 1;
      const iso = ano + '-' + String(numero).padStart(2, '0') + '-' + dia.padStart(2, '0');
      const data = new Date(iso + 'T00:00:00Z');
      if (!Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== iso || iso > hoje) return '';
      datas.add(iso);
    }
    return datas.size === 1 ? [...datas][0] : '';
  }

  function carregarOcr() {
    if (!carregamentoOcr) {
      carregamentoOcr = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './leitor-pix/tesseract.min.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      }).catch(erro => {
        carregamentoOcr = null;
        throw erro;
      });
    }
    return carregamentoOcr;
  }

  async function lerImagem(imagem, tarefa) {
    await carregarOcr();
    if (tarefa !== consulta) return '';
    const pasta = new URL('./leitor-pix/', location.href).href;
    const worker = await Tesseract.createWorker('por', 1, {
      workerPath: pasta + 'worker.min.js', corePath: pasta, langPath: pasta,
      workerBlobURL: false
    });
    tarefa.cancelar = () => worker.terminate();
    try {
      if (tarefa !== consulta) return '';
      const resultado = await worker.recognize(imagem);
      return resultado.data.text;
    } finally {
      tarefa.cancelar = null;
      await worker.terminate();
    }
  }

  async function extrair(file, tarefa) {
    if (file.type !== 'application/pdf') {
      const imagem = await createImageBitmap(file);
      try {
        const escala = Math.min(1, 2200 / Math.max(imagem.width, imagem.height));
        const tela = document.createElement('canvas');
        tela.width = Math.max(1, Math.round(imagem.width * escala));
        tela.height = Math.max(1, Math.round(imagem.height * escala));
        tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
        return await lerImagem(tela, tarefa);
      } finally {
        imagem.close();
      }
    }
    const pdf = await import('./leitor-pix/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = new URL('./leitor-pix/pdf.worker.min.mjs', location.href).href;
    const carregamento = pdf.getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false});
    try {
      const doc = await carregamento.promise;
      if (doc.numPages !== 1 || tarefa !== consulta) return '';
      const pagina = await doc.getPage(1);
      const texto = (await pagina.getTextContent()).items.map(item => item.str).join(' ');
      if (texto.trim()) return texto;
      const base = pagina.getViewport({scale: 1});
      const viewport = pagina.getViewport({scale: 1900 / Math.max(base.width, base.height)});
      const tela = document.createElement('canvas');
      tela.width = Math.ceil(viewport.width);
      tela.height = Math.ceil(viewport.height);
      await pagina.render({canvasContext: tela.getContext('2d'), viewport}).promise;
      return await lerImagem(tela, tarefa);
    } finally {
      await carregamento.destroy();
    }
  }

  function atualizar(tarefa) {
    if (consulta !== tarefa || !el('leituraPix') || el('forma').value !== 'PIX') return;
    el('usarDataPix').hidden = !tarefa.data || !tarefa.enviado;
    el('resultadoLeituraPix').textContent = tarefa.data
      ? 'Data identificada no PIX · ' + tarefa.data.split('-').reverse().join('/')
      : 'Confira a data do PIX e informe manualmente.';
  }

  async function ler(file, referencia) {
    limpar();
    if (el('forma')?.value !== 'PIX') return;
    const tarefa = { referencia, enviado: false, data: '' };
    consulta = tarefa;
    el('leituraPix').hidden = false;
    el('resultadoLeituraPix').textContent = 'Conferindo a data do PIX…';
    const limite = setTimeout(() => {
      if (consulta !== tarefa) return;
      tarefa.cancelar?.();
      tarefa.expirou = true;
      atualizar(tarefa);
    }, 18000);
    try {
      const texto = await extrair(file, tarefa);
      if (!tarefa.expirou) tarefa.data = dataPix(texto, el('data')?.max || '');
    } catch {
      tarefa.data = '';
    } finally {
      clearTimeout(limite);
      atualizar(tarefa);
    }
  }

  function enviado() {
    if (!consulta) return;
    consulta.enviado = true;
    if (consulta.data) atualizar(consulta);
  }

  return { iniciar, ler, limpar, enviado, dataPix };
})();
