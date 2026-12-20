const AGENDA_REVISAO_CLIENT_ID =
  '860394426284-mm0kjr7v566r3jkp6924slf4uq9th453.apps.googleusercontent.com';

const AGENDA_REVISAO_ACOES = new Set([
  'listarEventos',
  'listarEventosBootstrap',
  'buscarEventosPorData',
  'consultarContextoDataOrcamento',
  'listarOrcamentosInternos',
  'obterAgendaSyncInfo',
  'carregarConfiguracoes',
  'listarDuracoesPadrao',
  'listarProjetosSugeridos',
  'listarTiposEvento',
  'listarTiposCompromisso',
  'listarEventosFinanceiros',
  'obterAuditoriaEventoAgenda',
  'obterProjecaoFolhaAuditoriaEventoAgenda',
  'obterDashboardGestao',
  'obterDashboardGestaoV2',
  'obterMetaAnualDashboard',
  'obterFormacaoAgendaFutura'
]);

function exigirProprietarioNaRevisao_(usuario) {
  if (normalizarPerfilAcl_(usuario && usuario.PERFIL) !== 'proprietario') {
    throw new Error('FORBIDDEN_ACTION: revisao:acessar');
  }
}

function revisaoPermiteAcao_(acao) {
  return AGENDA_REVISAO_ACOES.has(acao);
}
