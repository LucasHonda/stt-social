# API interna — Fase 1

Base no NAS: `http://127.0.0.1:3181`. API não é pública. Todos os endpoints, inclusive health, `/docs` e `/openapi.json`, exigem `Authorization: Bearer <token interno>`. O token é lido do arquivo montado `/run/secrets/internal_api_key` (mínimo 32 caracteres); não inclua seu valor em comandos versionados ou logs. A CLI lê esse arquivo automaticamente.

`x-correlation-id` aceita 1–100 caracteres alfanuméricos, `_` e `-`; inválido/ausente gera UUID. A resposta devolve esse header. Submissões aceitam `Idempotency-Key` ASCII imprimível até 200 caracteres; ausência usa hash do pedido normalizado. Mesmo pedido/chave retorna registro existente e garante reenfileiramento quando necessário; conflito retorna 409. Schema rejeita propriedades desconhecidas.

| Método e rota | Contrato |
|---|---|
| GET /health | Saúde real e snapshots com timestamps |
| GET /media/capabilities | Providers, presets, schemaVersion |
| GET /media/providers | Snapshot de providers atualizado por probes reais a cada 60 s |
| POST /media/inspect | Enfileira inspect_media |
| POST /media/analyze | Enfileira analyze_media_quality |
| POST /media/frames | Enfileira extract_frames |
| POST /media/scenes | Enfileira detect_scenes |
| POST /media/tools/:tool | Ferramenta permitida, veja MEDIA-TOOLKIT.md |
| POST /timelines/validate | Validação estrutural síncrona, sem ler fontes |
| POST /timelines/dry-run | Plano, duração e estimativas, sem ler fontes/renderizar |
| POST /renders/reel | Timeline direta ou objeto contendo timeline/outputPrefix/priority |
| POST /renders/carousel | sources, options e prefixo opcional |
| GET /jobs | items com limit/offset, ordem criação decrescente |
| GET /jobs/:id | Registro persistido completo |
| GET /jobs/:id/logs | items de eventos, ordem crescente |
| GET /jobs/:id/result | id, status, result e error; não baixa mídia |
| POST /jobs/:id/cancel | Solicita cancelamento; terminal retorna inalterado |
| POST /jobs/:id/retry | Reenfileira FAILED/CANCELLED ocioso com mesmo ID, novo ciclo de até três tentativas |
| POST /jobs/:id/cleanup | Limpa cache retido de job terminal ocioso com verificação; retorna retained/released |

POST de job retorna registro PostgreSQL, não aguarda conclusão (status HTTP padrão Nest POST 201). Consulte status/result ou use CLI `--wait`. Campos persistidos usam snake_case (`output_prefix`, `used_provider`, `created_at`, `cancel_requested`). `result` e `error` podem ser null. Paginação exige inteiros não negativos; defaults jobs 20/logs 100, limites efetivos 100/500 (mínimo 1). Sem total; limit retornado reflete parâmetro pedido, não necessariamente limite aplicado.

Exemplo de frames:

```json
{"source":"mega:library/test/video.mp4","options":{"interval":5,"maxFrames":6,"width":480,"contactSheet":true},"priority":10}
```

Ferramentas aceitam `source` ou `sources`; `sources` tem precedência. O prefixo `mega:` é removido nesses endpoints. Para carousel e timeline use caminhos relativos sem esse prefixo. Fontes permitidas: `inbox/`, `library/`, `assets/`, `rendered/`; 1–20 fontes por tool/carousel. Opções específicas são validadas no worker: uma submissão aceita pode falhar posteriormente por opção inválida.

Exemplo de timeline versionada para validate/dry-run ou reel direto:

```json
{
  "schemaVersion":"1.0","projectId":"demo","title":"Teste",
  "output":{"width":1080,"height":1920,"fps":30,"fit":"cover","videoBitrate":"8M"},
  "timeline":[{"id":"clip-1","source":{"provider":"mega","path":"library/test/video.mp4"},"start":0,"end":5}],
  "audio":{"ambientVolume":0.8,"normalize":true},
  "overlays":[{"type":"text","text":"Viagem","start":0,"end":2,"position":"bottom-center"}],
  "render":{"provider":"auto","fallback":true}
}
```

Para prefixo explícito, envolva como `{"timeline": <timeline acima>, "outputPrefix":"rendered/reels/demo", "priority":10}`. Prefixo opcional deve ser `rendered/reels/<nome>` para reel, `rendered/carousels/<nome>` para carousel e `rendered/thumbnails/<nome>` para tools; nome alfanumérico, `_`/`-`, 1–100 caracteres. Sem prefixo usa UUID. O prefixo fica exclusivo do job.

```json
{"sources":["library/test/01.jpg","library/test/02.jpg"],"options":{"height":1350,"quality":90,"fit":"contain"},"outputPrefix":"rendered/carousels/demo"}
```

Validate retorna `{valid:true,timeline,duration,sourcesChecked:false}`. Dry-run inclui schemaVersion, duração, fontes, provider pedido, estimativas, operações, `dryRun:true` e `sourcesChecked:false`. Não garante existência, duração real ou integridade das fontes. Consulte TIMELINE-SCHEMA.md para transições, áudio e restrições.

Erros têm formato `{"error":{"code":"INVALID_REQUEST","message":"..."},"correlationId":"..."}`. HTTP 400 para erro de contrato/estado, 401 autenticação, 404 JOB_NOT_FOUND, 409 conflitos, 503 BACKPRESSURE, 500 erro interno. Job já enfileirado registra falha em seu campo error e logs; leitura do job pode retornar HTTP 200 com status FAILED. OpenAPI inclui Timeline e MediaRequest gerados de Zod para OpenAPI 3.0, schemas de bodies reel/carousel e descrições de erros POST. Opções dinâmicas de cada ferramenta e invariantes semânticas continuam complementados pelos schemas de runtime e MEDIA-TOOLKIT.md.


Cleanup não exige body. Só aceita FAILED/CANCELLED/COMPLETED sem execução ativa; manutenção concorrente é recusada (INVALID_STATE). Retorna os campos da limpeza do toolkit mais retained (arquivos restantes) e released (reserva liberada). released:false é retenção deliberada de primários não verificados/parciais divergentes; não constitui permissão para apagá-los. Erro de integridade pode interromper a operação. O estado terminal permanece. Retry é bloqueado enquanto maintenance estiver ativo.

# Extensão de publicação — Fase 2

As rotas abaixo usam o mesmo Bearer interno e correlation ID. A documentação OpenAPI da instância é a referência executável dos schemas. GETs paginados aceitam `limit` (máximo 100) e `offset`.

| Rotas | Finalidade |
| --- | --- |
| `GET /social/providers`, `/social/accounts`, `/social/accounts/:id` | Capacidades suportadas e metadados seguros de contas |
| `GET /social/accounts/:id/profile`, `/capabilities`, `/permissions`, `/limits` | Perfil atual, suporte, concessões históricas identificadas e quota real |
| `POST /social/accounts/instagram/connect` | URL OAuth com state opaco de 10 minutos |
| `POST /social/accounts/:id/validate`, `/refresh`, `/disconnect` | Validação, renovação elegível e eliminação local de credenciais |
| `POST /publications/validate`, `/dry-run` | Schema/proveniência; não promete inspeção completa dos bytes |
| `POST/GET /publications/drafts`, `GET/PATCH/DELETE /publications/drafts/:id` | Criar/listar/consultar/editar/cancelar rascunho |
| `GET /publications/:id/preview` | Plano, hashes, mídias, legenda, ordem, agenda e aprovação |
| `POST /publications/:id/approve`, `/publish` | `{confirm:true,version:N,planHash:"SHA256"}` obrigatório |
| `POST /publications/:id/schedule`, `/reschedule` | Campos de confirmação + `scheduledAt` com offset e `timezone` IANA opcional; alteração cria versão e exige nova aprovação |
| `POST /publications/:id/cancel`, `/reject`, `/cleanup`, `/reconcile` | Estados controlados; reconciliação nunca reenvia publicação |
| `GET /publications/:id/status`, `/logs`, `/result`, `/insights` | Estado/auditoria/resultado/snapshot de métricas reais ou null |
| `GET /publications/history`, `/publishing/settings` | Histórico confirmado e suspensão persistente |
| `POST /publishing/pause`, `/resume` | Suspensão global/por conta; resume exige confirmação, TEST ou SUPERVISED |
| `POST /publication-tools/:tool` | As 23 ferramentas tipadas de `src/publication-tools.ts`, com schemas OpenAPI próprios |

Contratos das ferramentas: as cinco consultas de conta recebem `{accountId}`; validate/create draft recebem `{plan}`; update recebe `{id,plan}`; preview/delete/reject/cancel/status/insights recebem `{id}`; approve/publish recebem `{id,confirm:true,version,planHash}`; schedule/reschedule acrescentam `{scheduledAt,timezone?}`; history recebe `{limit?,offset?}`; pause recebe `{accountId?}`; resume recebe `{confirm:true,mode?,accountId?}`. Campos desconhecidos são rejeitados pelo Toolkit.

Saídas: consultas de conta retornam perfil/capacidades/permissões/quota identificadas; rascunhos e mutações retornam o registro persistido com `id`, `plan`, `version`, `plan_hash` e `status`; preview retorna `planHash`, `approved`, `preparedArtifacts` e `publicationSideEffects:false`; validação retorna `artifactsInspected:false`, avisos e `readyForRealPublication:false` até preparação completa; resultado distingue TEST simulado de PUBLISHED confirmado. Insights são números reais ou null. Suspensão retorna `{mode,enabled}`. Não há tokens nas saídas de conta.

Erros seguem `{error:{code,message},correlationId}`. Exemplos: `APPROVAL_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `ARTIFACT_CONFLICT`, `CAPABILITY_UNSUPPORTED`, `PUBLISHING_PAUSED`, `CONFIRMATION_REQUIRED`, `PUBLICATION_UNKNOWN`, `CACHE_RETAINED`. Auditoria não inclui tokens, códigos OAuth, URLs assinadas ou segredos.

As únicas rotas do processo público são `GET /social/oauth/instagram/callback`, `GET/HEAD /media-delivery/<opaque>`, `GET /privacy`, `/terms`, `/data-deletion`. Não são rotas públicas da API interna.

