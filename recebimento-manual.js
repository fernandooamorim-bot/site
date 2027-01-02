// Executado dentro do lock financeiro, antes de gravar a entrada ou gerar a comissão.
function verificarRecebimentoManual_(livro, dados, data, valor) {
  const iso = dataBanda_(data);
  const informada = String(dados.dataRecebimento || '');
  if (informada !== iso && informada !== iso.split('-').reverse().join('/')) {
    throw new Error('Informe uma data de recebimento válida.');
  }
  const hoje = dataBanda_(new Date());
  if (iso > hoje) throw new Error('A data do recebimento não pode ser futura.');
  if (iso < hoje && dados.dataConfirmada !== iso) {
    return { sucesso: false, codigo: 'CONFIRMAR_DATA', mensagem: 'Confira e confirme a data do recebimento.' };
  }

  if (!livro.length || livro[0][15] !== 'STATUS') {
    throw new Error('Confira a estrutura das movimentações financeiras.');
  }
  const recebimentos = recebimentosDoEventoNoLivro_(livro, dados.idEvento);
  const iguais = recebimentos.filter(item =>
    item.ddata === iso && item.valor === valor && item.saldoDisponivel > 0
  );
  if (!iguais.length) return null;
  // A confirmação vale só para os lançamentos que o operador já conferiu.
  const ids = iguais.map(item => String(item.id)).sort();
  if (dados.duplicidadesConfirmadas === JSON.stringify(ids)) return null;
  return {
    sucesso: false,
    codigo: 'POSSIVEL_DUPLICIDADE',
    ids,
    mensagem: 'Já existe recebimento com a mesma data e valor neste evento.'
  };
}
