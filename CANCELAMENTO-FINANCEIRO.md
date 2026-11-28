# Cancelamento com histórico financeiro — 27/11/2026

O status operacional CANCELADO encerra a realização e o saldo a receber, preservando o contrato original e os movimentos. Os dashboards incluem caixa líquido e pagamentos processados de cancelados; excluem esses registros da contagem de shows, contratos ativos e estimativas futuras. O percentual recebido dos contratos ativos não inclui retenções.

## Operação

Na Agenda, o Proprietário solicita Cancelar, informa o motivo e confirma o resumo financeiro atual. A confirmação é revalidada sob lock. Obrigações pendentes com terceiros impedem o encerramento financeiro até regularização; não são presumidas dispensadas. Pagamentos processados permanecem intactos. A previsão de comissão é encerrada no total gerado e pago. NF mantém confirmação fiscal e seu movimento processado no cancelamento financeiro.

Para devolver valores, primeiro efetue a devolução real e registre em Central Financeira > Estorno. O registro não transfere dinheiro. Após cancelamento, somente o Proprietário pode registrar reembolso. A devolução pode ser parcial ou total; o backend valida o saldo acumulado do recebimento. A operationKey fica no livro para evitar duplicação após falha de conexão ou atualização do resumo. Reembolsos de cancelados não descontam automaticamente comissões preservadas; devoluções de fornecedores exigem tratamento específico.

Nenhuma migração nem cancelamento de evento real é executado na implantação. O livro é a fonte de verdade. O contrato original não é reescrito como receita de retenção; a retenção é o recebimento líquido de estornos. Obrigações tributárias e cobranças externas não são canceladas por esta ação.

## Validação e publicação

Base backend: 6a08da98fb347451c85b7d1e7bf16900986e7f8a (backend-main).
Base frontend: 4122de4c5bd1c0d4bc6021687a6b0401af60b2a2 (main).
Apps Script anterior: versão 423, implantação AKfycbx-hCrZUTiTcRMffvq9mPCXsGkSCOhKyUODe16s5PoVaujTgAp2RzYf15q7VKKvV6jYLw.
A base Git do backend foi comparada com todos os arquivos da versão 423 baixada do Apps Script: equivalência confirmada.

Testes: suíte local com 103 aprovados e 1 TODO preexistente; auditoria estática e sintaxe aprovadas. Testes direcionados: retenção integral, devolução parcial/integral, dois dashboards, resumo da Central, comissão preservada, saldo cumulativo, repetição de operação, proprietário, confirmação concorrente, passagem pela confirmação fiscal e desbloqueio da interface. Nenhum teste gravável em produção.

Rollback antes de uso: reverter os commits desta entrega nas duas branches e reassociar somente a implantação indicada à versão 423. Depois de usar cancelamento financeiro, um rollback simples restauraria a exclusão de cancelados dos indicadores; preferir correção adiante ou manter a correção de relatórios. Rollback de código não reverte movimentações nem cancelamentos gravados.
