# Custos e limites de IA

Há dois regimes separados: API paga OpenAI e uso privado da assinatura do titular pelo CLI oficial Claude Code. Selecionar/configurar um provider não autoriza ampliar orçamento, habilitar extra usage ou trocar para API paga.

## Claude Code e assinatura pessoal

A autenticação Pro `claude.ai` foi verificada no NAS; o usuário confirmou uso exclusivo da própria assinatura e extra usage desabilitado. Essas duas confirmações são atestações humanas, não leitura automática de faturamento. Não foram chamadas APIs pagas nesta validação. A mensalidade já contratada, o saldo da assinatura e eventual fatura não foram auditados pelo STT Social.

Para `claude_code`, `costEstimate` e `costActual` são null. Tokens de entrada/saída/cache são registrados somente quando retornados pelo CLI. Eventual `total_cost_usd` nativo é preservado como `usage.nativeReportedCostUsd` com tipo `API_EQUIVALENT_NOT_BILLING`: referência equivalente de API, não cobrança observada. Null não significa custo comprovadamente zero. Não somar esse campo como despesa faturada.

Limites de sessão/semana da assinatura são compartilhados com outros usos do titular. O aplicativo não conhece percentual restante nem renovação; campos ausentes continuam null. Limite detectado pausa a fila, sem fallback pago ou tentativa de contornar quota. Retomada é humana. `UNKNOWN` conserva a ambiguidade e não é repetido automaticamente; cache validado evita inferência duplicada quando a identidade do pedido coincide.

O controle local também limita pedidos pendentes (quatro), frames (12 por pedido), bytes (16 MiB por pedido, reserva compartilhada 64 MiB), timeout e tentativas anteriores ao início do processo. Esses limites não ampliam a assinatura nem comprovam disponibilidade futura.

## API OpenAI

`ai_settings`, `ai_calls` e `ai_response_cache` persistem configuração, reservas, utilização e respostas. Limites diário/mensal usam UTC; projeto e execução possuem tetos próprios. A reserva ocorre em transação com advisory lock antes da chamada. Configuração incompleta, limites não positivos ou excesso de orçamento bloqueiam geração. Reservas ambíguas são mantidas conservadoramente.

Uso por tokens alimenta estimativa conforme registro de preços no código; `actual_usd` permanece null sem custo financeiro oficial. Preço de reserva pode conter margem. Não apresente estimativa como fatura. Circuit breaker e timeout limitam falhas; não há troca automática para modelo mais caro. Cache vincula projeto, fonte, modelo, prompt, schema, amostras e limite de saída.

Estado final verificado em 2026-12-06: global `claude_code`, autenticado e disponível; `paidEnabled=false`, modelos OpenAI vazios e orçamentos zero. Claude pessoal está habilitado. Nenhuma autorização para API paga foi concedida por essa habilitação pessoal.

Consulte [AI-PROVIDERS.md](AI-PROVIDERS.md) e [CLAUDE-CODE-PROVIDER.md](CLAUDE-CODE-PROVIDER.md). Relatórios e ledger indicam o que realmente executou; fixtures, estimativas e equivalentes nativos não demonstram faturamento.

As projeções de custo de runs Claude são `null` (desconhecidas), inclusive em históricos mistos; valores equivalentes do CLI não são faturamento. O dashboard mostra travessão para valor desconhecido e preserva zero quando explicitamente conhecido. Nove cenários PostgreSQL e o teste do formatador verificam essa distinção.
