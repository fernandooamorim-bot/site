const AGENDA_HOMOLOGACAO = Object.freeze({
  scriptId: '1i3_c-gdrO23ETvYlpeot7jCJp2esPlj6rQ8VpxIG25jX7b_oeaMUV4QQ',
  planilhaId: '1oAKCVsBo-IY9ZrTO2baf5MifLXK4hez1nhAhmGzJwlE',
  googleClientId: '860394426284-fo8mlc3ua543jmnkiajkbkk2vin2vvsh.apps.googleusercontent.com'
});

function agendaEhHomologacao_() {
  return typeof ScriptApp !== 'undefined' &&
    typeof ScriptApp.getScriptId === 'function' &&
    ScriptApp.getScriptId() === AGENDA_HOMOLOGACAO.scriptId;
}

function prepararPlanilhaAgendaHomologacao_() {
  const esperada = AGENDA_HOMOLOGACAO.planilhaId;
  const ativa = SpreadsheetApp.getActiveSpreadsheet();
  if (ativa && ativa.getId() !== esperada) {
    throw new Error('HOMOLOGACAO_PLANILHA_INCORRETA');
  }
  if (!ativa) {
    SpreadsheetApp.setActiveSpreadsheet(SpreadsheetApp.openById(esperada));
  }
}
