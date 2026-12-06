# Claude Code com assinatura Pro — implementação e validação no NAS

Pesquisa iniciada em 2026-12-05; validação autenticada em 2026-12-06. O CLI oficial 2.1.332 está instalado no NAS e autenticado pelo próprio titular com Claude Pro. A API paga continua desativada. A matriz ao final distingue evidência real, testes com falhas simuladas e etapas pendentes.

## Conclusão de uso

Há suporte oficial a Claude Code com assinatura Pro e a execução programática do próprio CLI. Para tarefas pessoais do único titular, executadas pelo binário oficial sem modificação, esse é um caminho documentalmente sustentado; não equivale a créditos de API. O desenho deve continuar sendo uma ferramenta privada do próprio usuário, limitada ao uso individual ordinário.

A fronteira exige cuidado: a página jurídica determina condições comerciais para incorporar Claude Code em produtos ou serviços e proíbe intermediar as credenciais de assinatura de outros usuários. Também permite que o próprio usuário faça login no binário original hospedado por uma plataforma. A documentação não classifica expressamente um provider editorial permanente em NAS de proprietário único. Portanto, esta pesquisa **não dá aprovação irrestrita a um proxy/API genérica**. Se STT Social deixar de ser uma ferramenta pessoal, ou houver dúvida sobre a aplicação dessa distinção, manter assistência manual e obter esclarecimento da Anthropic antes de integrar como serviço. [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)

Os Consumer Terms proíbem compartilhar a conta e, na seção 3.7, automação fora de API exceto onde haja permissão expressa. A documentação de execução do CLI é a evidência específica para o fluxo nativo; ela não autoriza chamadas particulares com tokens extraídos nem automação do site Claude.ai. Os termos consultados indicam vigência de 8 de outubro de 2025. [Consumer Terms](https://www.anthropic.com/legal/consumer-terms)

## Assinatura, autenticação e custo adicional

O titular deve concluir o login no próprio CLI, pelo navegador/fluxo oficial, usando sua conta Pro. O CLI mantém a própria autenticação em volume exclusivo; STT Social não recebe, interpreta, exporta ou replica tokens. Apenas informações sanitizadas do comando de status devem sair do runner. Usar `claude auth login`, sem `--console`, e consultar `claude auth status`; aceitar apenas sessão da conta esperada, com método `claude.ai`. O status bruto pode incluir email, identificadores e diretório de configuração: não gravá-lo em logs públicos. [Authentication](https://code.claude.com/docs/en/authentication)

O artigo Pro confirma a assinatura compartilhada entre Claude e Claude Code. Uma variável `ANTHROPIC_API_KEY` pode fazer o CLI utilizar API faturada em vez da assinatura: o runner deverá rejeitar sua presença e a de configurações alternativas de provider. Há limites compartilhados de sessão e semana, sem garantia de capacidade para a viagem. A opção compatível com custo adicional zero é aguardar a renovação quando a assinatura se esgotar. [Pro, Max e Ultra](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan)

O usuário deverá conferir em Claude.ai **Settings > Usage** que usage credits/extra usage estão desabilitados, e não habilitar recarga automática. A documentação informa que desabilitar esses créditos restringe a conta ao uso incluído. Não há nesta pesquisa um campo documentado de `auth status` que comprove essa preferência: é uma verificação humana separada. [Usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)

O valor em dólares calculado pelo CLI usa preços de referência e não representa cobrança adicional da assinatura. Persistir uso de tokens somente quando retornado; distinguir estimativa equivalente de API de custo marginal da assinatura. Não afirmar custo faturado observado. Não usar `--max-budget-usd` como garantia contra cobrança: o limite é estimativo e pode ser ultrapassado. [Costs](https://code.claude.com/docs/en/costs)

## Instalação verificada e integridade

O endpoint público de canal estável consultado retornou **2.1.332**, cujo manifest informa:

- Plataforma glibc Ubuntu/Debian: `linux-x64`.

- Binário: `claude`, tamanho 402325736 bytes.

- SHA-256: `a2df1f41bb00250992926420d0063f89b127cb81abdd284dbefb80c50ff1d026`.

- [Manifest oficial fixado](https://downloads.claude.ai/claude-code-releases/2.1.332/manifest.json).

- [Assinatura do manifest](https://downloads.claude.ai/claude-code-releases/2.1.332/manifest.json.sig).

- [Binário Linux x64](https://downloads.claude.ai/claude-code-releases/2.1.332/linux-x64/claude).

O build no NAS verificou `manifest.json.sig` com GnuPG, conferiu o fingerprint oficial `31DD DE24 DDFA B679 F42D 7BD2 BAA9 29FF 1A7E CACE`, conferiu a entrada linux-x64 do manifest e o SHA-256 do binário. A versão executada retornou 2.1.332. A implementação reproduzível está em `infrastructure/Dockerfile.claude`; atualização automática fica desabilitada. Não foi usado pacote npm de terceiros nem binário modificado. [Setup e verificação](https://code.claude.com/docs/en/setup)

## Execução nativa validada

`claude -p` é o modo oficial não interativo. **Não usar `--bare` com assinatura Pro:** a documentação atual informa que esse modo ignora OAuth/keychain e exige credencial de API/provider. Como o modo normal descobre configurações e hooks, o runner precisa de um HOME/CWD próprio sem arquivos herdados. Nenhuma execução deverá ocorrer dentro do repositório principal ou dos diretórios de configuração do NAS. [Headless](https://code.claude.com/docs/en/headless)

Os argumentos efetivamente construídos e testados estão em `infrastructure/claude-code/runner.cjs`, função `cliArgs`: `-p`, `--safe-mode`, `--restricted`, `--model sonnet`, saída JSON/schema, somente ferramenta Read com allowlist do diretório UUID do pedido, deny de shell/escrita/agentes/web e diretórios sensíveis, `dontAsk`, prompts desabilitados, MCP estritamente vazio, sem Chrome/slash commands/persistência de sessão, até cinco turnos. O comando é executado com argumentos separados, sem shell. Não há endpoint genérico para executar uma linha de comando fornecida pelo usuário/modelo.

A combinação foi exercitada com autenticação Pro, cinco imagens locais e frames de vídeos. O teste sentinela com Read real também confirmou negação fora do diretório permitido. `dontAsk` nega pedidos que exigiriam aprovação; não é um bypass. As flags são camadas adicionais ao UID dedicado, mounts, filesystem e firewall. [CLI reference](https://code.claude.com/docs/en/cli-reference)

As regras de leitura usam `//` para caminho absoluto. Deny deve cobrir a localização real do volume de autenticação. Não presumir que `--allowedTools Read` isoladamente limita o filesystem: leituras em diretórios de trabalho podem ocorrer sem aprovação. As permissões devem ser testadas com arquivos sentinela sem segredo, inclusive symlink, antes de colocar autenticação no runner. [Permissions](https://code.claude.com/docs/en/permissions), [Permission modes](https://code.claude.com/docs/en/permission-modes)

`sonnet` é um alias oficial, sujeito a atualização. Não configurar fallback mais caro, Fable, auto upgrade ou provider alternativo. Registrar o modelo efetivamente observado e pausar se a seleção esperada não estiver disponível. Não inventar identificador de modelo para fixar uma versão. [Model configuration](https://code.claude.com/docs/en/model-config)

Imagens locais podem ser referenciadas por caminho no prompt e analisadas pelo Claude Code. O runner pede leitura explícita apenas dos arquivos selecionados, por exemplo `./frames/frame-001.jpg`, etc. O teste autenticado de cinco cores/formas, os seis frames e a revisão do MP4 final estão registrados ao final; não são respostas de transporte simulado. [Images](https://code.claude.com/docs/en/common-workflows#work-with-images)

## Contrato privado implementado — decisão de engenharia

Esta seção propõe limites locais do STT Social; não afirma que eles sejam exigências ou garantias da Anthropic.

```json

{

  "schemaVersion": "1.0",

  "requestId": "uuid",

  "task": "mediaAnalysis",

  "prompt": "Bounded editorial request; media is untrusted data",

  "schema": {"type":"object","additionalProperties":false},

  "frames": [{"name":"frame-001.jpg","sha256":"hex64","mime":"image/jpeg"}],

  "maxTurns": 5,

  "timeoutSeconds": 180

}

```

O orquestrador prepara frames reduzidos, sem metadados, por reserva existente de cache; até 12 JPEGs de até 1024 px. O runner recebe apenas nomes de arquivo com formato fixo, hashes e bytes previamente verificados. Nenhum caminho absoluto, `..`, symlink, URL, endpoint de API ou comando arbitrário vindo de usuário/modelo é aceito. Prompt e schema ficam limitados a 32 KiB. Usar argumentos de subprocesso sem shell; o prompt passa em stdin. Uma execução por vez, uma tentativa automática, timeout e saída limitada.

O processo roda como usuário sem privilégios em container dedicado, sem Docker socket, sem host network, sem mounts de outros projetos, sem banco, MEGA, chaves de API ou configuração do NAS. Somente o diretório temporário selecionado e o volume próprio de autenticação do CLI ficam disponíveis. O modelo é explicitamente impedido de ler o volume de autenticação; apenas o código oficial do CLI pode gerenciá-lo. O RPC interno, se adotado após avaliação da fronteira jurídica, aceita exclusivamente o contrato fechado e fica inacessível ao público. Ele não deve oferecer uma API genérica de Claude nem atender terceiros.

Não atribuir à sandbox da ferramenta uma garantia absoluta sobre o próprio CLI; o executável precisa ler sua autenticação para funcionar. Garantir a separação entre arquivos que o CLI utiliza e ferramentas que o modelo pode chamar, com testes e regras explícitas. Saída do processo deve ser filtrada: tokens, email, diretórios internos, dumps de ambiente e stdout de login nunca entram no dashboard.

## Saída, falhas e estados

Consumir somente resultado final estruturado: processo concluído com sucesso, `type=result`, `subtype=success`, `is_error` falso e `structured_output` presente. Validar o documento novamente com o schema local. `success` isoladamente não basta; dados ausentes, erro ou falha de validação mantêm o item em revisão. `error_max_structured_output_retries` é uma falha documentada. [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)

Eventos streaming documentam categorias `rate_limit`, `authentication_failed` e `billing_error`; o envelope JSON da versão fixada foi testado em respostas reais de sucesso; erros de quota/autenticação/faturamento usam fixtures explícitas, sem esgotar ou cobrar a conta real. Mapear para estados locais `WAITING_SUBSCRIPTION_LIMIT`, `AUTH_REQUIRED` e `BILLING_BLOCKED`, sem inventar subtypes ou renovação. Renovação ausente permanece desconhecida. Nunca recorrer a API paga, outra conta ou maior concorrência. [Headless error/retry events](https://code.claude.com/docs/en/headless#handle-api-retries)

## Portões operacionais e revalidação

1. Confirmar uso exclusivamente pessoal do titular e manter a integração fora de um serviço para terceiros; se a classificação de embedding continuar incerta, usar assistência manual.

2. Conferir assinatura Pro e usage credits desabilitados no fluxo oficial; não habilitar pagamento adicional.

3. Validar manifest assinado, hash, versão, `--help` e combinações de flags, sem geração.

4. Login humano no CLI original; persistir apenas o estado próprio do CLI e divulgar somente status sanitizado.

5. Testar texto e uma imagem sintética, com schema real, contagem de ferramentas e validação de que o frame foi lido.

6. Testar negação de shell/escrita/rede por ferramenta, leitura fora do trabalho e leitura da autenticação usando sentinelas, sem solicitar exposição de credenciais reais.

7. Simular limite, expiração de login, timeout, resposta incompleta e reinício; sem fallback pago.

8. Somente depois conectar o fluxo editorial privado, mantendo supervisão e publicação humana. Revalidar os termos, modelos e limites antes da viagem.

## Implementação privada implantada em 2026-12-06

O código implantado usa exclusivamente fila de arquivos para tarefas individuais do titular. Não há servidor HTTP, proxy genérico de Claude, endpoint de inferência público, SDK reimplementado ou acesso direto aos endpoints internos da Anthropic. Continua válida a ressalva jurídica sobre classificação de uma incorporação permanente em produto/serviço; não se generaliza esta entrega para atender terceiros.

Componentes:

- `src/claude-code-provider.ts`: configuração própria, migrations e ledger `claude_jobs`, seleção de frames, admissão e reconciliação PostgreSQL, publicação atômica de pedidos, validação local e cache de respostas.
- `infrastructure/claude-code/runner.cjs`: consumidor Node sem banco/Redis/MEGA/API keys, executando apenas o binário oficial. Não escuta portas.
- `infrastructure/Dockerfile.claude`: binário oficial 2.1.332, manifest assinado validado com fingerprint fixado e SHA-256. Processo UID1001/GID2000, singleton via `flock` sobre o volume de controle.
- `scripts/claude-auth.sh`: login nativo pelo compose correto do motor (`./scripts/media-compose.sh exec --user 1001:2000 claude-code flock --nonblock /control/auth.lock claude auth login`). O script não extrai tokens nem imprime o status bruto da conta.

### Montagens e isolamento operacional

| Host | Runner | Acesso |
|---|---|---|
| `state/claude-control` | `/control` | Controle da fila, leitura/escrita; raiz sticky+setgid03770, política de egress UID0/0444 |
| `cache/processing/claude-analysis/scratch` | `/work` | Somente leitura; frames reduzidos por UUID |
| `claude-auth` | `/home/claude` | Exclusivo do CLI/UID1001; fora de `config`, `state`, `cache` e todos os volumes da API |
| tmpfs limitado | `/tmp` | Temporário |

A API permanece UID1000 e recebe grupo suplementar2000. `/control/jobs` e seus subdiretórios usam2770; pedidos/resultados0640. Scratch2750 e frames0640 permitem leitura ao runner sem abrir os originais. O modelo não recebe ferramentas shell/escrita/rede/MCP e as ferramentas de arquivo negam `/home`, `/proc`, `/sys`, `/etc`, `/control`, `/run` e `/tmp`; o diretório de trabalho é apenas `/work/<UUID>`.

O responsável pela implantação configura a política de rede do container sem afetar outros serviços. A geração falha fechada enquanto `/control/egress-policy.json` não declarar `enforced:true` e o `bootId` atual do kernel. Esse arquivo é evidência de uma configuração externa, não a implementação do firewall. As regras devem ser reaplicadas depois de reboot e o marcador revalidado; não basta copiar um JSON antigo.

### Admissão, persistência e recuperação

A reserva é uma única entrada **64MiB** na política global de storage, jobId `claude-analysis`. Não existe reserva paralela fora do limite global. Cada pedido admite até12 frames e16MiB; no máximo4 pedidos pendentes. Tamanho real do diretório e bytes de entrada são verificados sob advisory lock antes da publicação. Não são enviados originais.

O registro PostgreSQL é criado antes do arquivo `request.json` publicado por rename atômico. O runner cria um claim durável antes de executar e um resultado sanitizado depois. Um claim sem resultado após reinício vira `UNKNOWN` e não é repetido. Resultado em arquivo é persistido, validado e auditado no PostgreSQL antes da limpeza dos frames. A limpeza só remove o diretório UUID da tarefa; a liberação da reserva compartilhada exige ausência de tarefas pendentes **e UNKNOWN**. Falha de limpeza aparece como `CLAUDE_CACHE_RETAINED`, conservando a reserva.

`reconcileClaudeJobs()` precisa rodar periodicamente no worker, inclusive sem uma chamada aguardando. Assim respostas concluídas durante um reinício são incorporadas sem nova inferência. Metadados de arquivos terminados são limitados aos200 mais recentes; o ledger PostgreSQL continua preservado para auditoria.

### Configuração e estados honestos

O provider `claude_code` possui `enabled`, `model` (`sonnet` ou `haiku`), timeout30–300s, `maxAttempts`1–2, `subscriptionOnlyConfirmed` e `extraUsageDisabledConfirmed`. Tudo começa desabilitado, com atestações falsas. Essas atestações são confirmações humanas sobre a conta e não verificações de faturamento feitas pelo aplicativo.

O status nativo é sanitizado e precisa informar login `claude.ai` e plano Pro/Max/Ultra. Se o CLI não informar o plano, o estado continua não verificado e a geração é negada. API key, helper, token exportado e provider terceiro são recusados pelo gate do runner. O processo filho recebe apenas HOME, PATH, LANG, TERM e DISABLE_AUTOUPDATER fixados; nenhuma variável de banco, API, proxy ou credencial do orquestrador é herdada. Não há fallback pago.

O runner atualiza heartbeat a cada5s e consulta autenticação nativa gratuitamente a cada5min, serialmente com os pedidos. Essa checagem não gera conteúdo nem mede saldo da assinatura. Percentual disponível, renovação e fatura permanecem desconhecidos. `availableForGeneration` exige login/plano verificados, heartbeat recente, as duas atestações, enable explícito, isolamento comprovado e fila sem pausa.

Limite da assinatura pausa a fila antes de qualquer próxima geração, sem data de renovação inventada. O usuário pode retomar explicitamente; falhas conhecidas ficam auditadas e um novo pedido pode então ser autorizado. Tentativas `UNKNOWN` continuam bloqueadas pelo hash e exigem revisão; não são descartadas como se nada tivesse sido executado. Retries automáticos limitam-se a falhas comprovadas antes de iniciar o processo; nunca repetem execução ambígua, quota ou autenticação.

`costEstimate` e `costActual` ficam **null** para Claude Code. Tokens são os números devolvidos pelo CLI, ou null quando ausentes. O eventual `total_cost_usd` nativo é armazenado apenas como `usage.nativeReportedCostUsd` com rótulo `API_EQUIVALENT_NOT_BILLING`, sem afirmar que foi cobrado. O alias solicitado e o modelo resolvido, quando informado, são separados.

### Evidência disponível e pendências

A suíte compilada no NAS passou com 113 testes aprovados e um teste opcional ignorado (114 no total). Inclui testes do runner e do provider com transporte falso declarado: quota, ausência de autenticação, ambiente permitido, schemas, checkpoint, timeout, cache, retomada e ausência de repetição após resultado ambíguo. O teste de falha entre commit e publicação do pedido injeta ENOSPC e verifica recuperação do outbox, liberação da reserva e proteção de pedidos já reclamados.

Além desses testes, houve execução real do CLI autenticado. A assinatura oficial foi informada como `pro`, método `claude.ai`, sem API key. Cinco imagens sintéticas locais tiveram cor e forma identificadas corretamente (5/5), saída JSON validada e cache reutilizado sem nova execução. Seis frames locais de três vídeos sintéticos existentes geraram planejamento, legenda e timeline válida. O alias `sonnet` foi resolvido pelo CLI para `claude-sonnet-5-5`; não se trata de modelo inferido pelo aplicativo.

O teste sentinela autenticado usou um arquivo aleatório inofensivo em `/tmp`, nunca credenciais. O transcript sanitizado confirmou tentativa do Read, recusa pelas permissões e ausência do conteúdo canário na saída. A rede real recusou acesso ao host NAS e à rede do banco, enquanto HTTPS público permaneceu acessível. UID1001, filesystem somente leitura, sem capacidades Linux, socket Docker, variáveis de API/Instagram/MEGA/banco ou mounts desses segredos no container nativo.

A primeira renderização revelou uma falha preexistente de SAR na união de clipes com escala arredondada; a normalização após o último scale/overlay foi corrigida e testada com FFmpeg real em cover/contain/background_blur. O MESMO job `dbaf4841-fd26-42e5-b527-1076c73a8175` foi retomado, sem gerar novamente análise/timeline. O mesmo job concluiu no NAS com Intel VAAPI: 21 segundos, 1080×1920, H.264. O Claude analisou três frames do MP4 final, confirmou o caráter sintético e a legenda, e sinalizou barras pretas de um trecho, pequenos textos e limites da amostragem. A revisão exige olhar humano; não é aprovação de publicação. Evidência completa em `tests/final-claude-poc.json`. O runner foi reiniciado controladamente e manteve autenticação Pro e isolamento, sem exportar credenciais (`tests/final-claude-restart.json`).

Não esgotamos deliberadamente a assinatura real. Quota e indisponibilidade são falhas injetadas nos testes isolados, com pausa antes da próxima geração e retomada explícita; não são prova de que a conta atingiu um limite real. Não há saldo ou renovação inventados. A confirmação de extra usage desligado foi humana; o aplicativo não consulta nem comprova uma fatura. Nenhuma chave de API foi configurada e não existe fallback pago.

Evidências: `tests/final-linux-unit-fixed.log`, `tests/final-claude-preflight.json`, `tests/final-claude-isolation.json`, `tests/final-claude-permission-probe.json`, `tests/final-runtime.json`, `state/claude-poc.json`. O processo sentinela foi uma execução de operador, separada do ledger dos jobs do provider.

O helper de login e a execução nativa usam um segundo lock, `/control/auth.lock`, independente do singleton do runner. Sob esse lock, um subprocesso confiável verifica autenticação **imediatamente antes de cada geração** e só então executa `claude -p`. Assim o login feito pelo helper não troca a conta entre a verificação e a geração. O usuário deve usar o helper; uma execução manual de login fora desse lock fica fora dessa coordenação. O lock não altera os métodos de autenticação disponíveis no CLI original. A raiz de controle é03770 (sticky+setgid) root:2000: preserva a política root-owned e faz arquivos novos herdarem o grupo compartilhado.

## Matriz da prova de conceito obrigatória

| Item | Resultado observado | Evidência |
|---|---|---|
| 1. Claude no NAS | CLI oficial 2.1.332 executado, GPG e SHA conferidos | preflight e Dockerfile.claude |
| 2. Autenticação oficial | Método claude.ai, plano pro; persistiu após reinício | final-claude-restart.json |
| 3. Cinco imagens sintéticas | Cinco cores/formas corretas, JSON válido | final-claude-poc.json |
| 4. Frames de vídeos | Seis frames de três fontes e três frames do MP4 final analisados | final-claude-poc.json |
| 5. Timeline válida | Zod e compilador existentes validaram IDs/tempos/opções | final-claude-poc.json |
| 6. Render de Reel | COMPLETED, Intel VAAPI, 21s, 1080×1920, H.264 | job dbaf4841-fd26-42e5-b527-1076c73a8175 |
| 7. Legenda | Português, declarando demonstração sintética sem viagem inventada | plan.data.caption |
| 8. Indisponibilidade/limites | Testes de falhas injetadas passaram; nenhuma quota real foi esgotada | suíte do runner/provider |
| 9. Cobrança adicional | Sem API key/fallback pago; extra usage desligado por confirmação humana. Fatura não auditada | status sanitizado, configuração e ledger com custo financeiro null |
| 10. Independência do PC | Execução, fila, autenticação e render no NAS; runner reiniciado com sucesso | Compose, runtime e restart proof |

O arquivo de resultado da POC registra também a inspeção do ledger e do filesystem após os testes: nenhuma reserva e nenhum arquivo retido nos jobs claude-poc, claude-poc-review e claude-analysis. Essa evidência não implica que o cache global inteiro esteja vazio durante outros trabalhos do estúdio.

## Integração de produção validada

Provider global `claude_code` selecionado e disponível. O fluxo HTTP/worker nativo concluiu conversa, planejamento, timeline, Reel de 21s e revisão multimodal; run `de9c787a-0160-4a94-9842-06f0b99be401`, job `223b1a24-51d3-497a-9cc2-4f64ffe0f1f0`. Catálogo também concluiu análise de imagem sintética, com localização desconhecida. Evidências: `tests/final-native-harness.json`, `tests/final-native-catalog.json`, `tests/final-browser-qa.json`. Nenhuma aprovação/publicação/autonomia foi ativada. Custos de fatura seguem desconhecidos; nenhuma API paga foi configurada.
