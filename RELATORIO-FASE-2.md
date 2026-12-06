# STT Social — relatório da Fase 2

Data: 05/12/2026. Observação final: 21:21:38 UTC (18:21:38 em São Paulo). **Fase ainda não integralmente concluída:** conta Meta/OAuth e publicações reais dependem de configuração e autorizações humanas. Nenhuma publicação no Instagram foi feita.

## 1. Resumo executivo

Motor implementado e implantado no NAS, com rascunhos, planos versionados, aprovação, agendamento, suspensão persistente, fila isolada, entrega temporária de mídia, OAuth, criptografia e recuperação. Test Mode usa MEGA e validação de mídia reais, mas não faz chamadas de publicação à Meta. Os cenários externos simulados estão identificados nos arquivos de evidência. O computador pessoal não participa do runtime.

## 2. Arquitetura implementada

Módulos TypeScript em `src/`, conforme a arquitetura existente. PostgreSQL e Redis da Fase 1 reutilizados. Fila `stt-social-publication`, concorrência global/local 1; locks PostgreSQL por publicação. API interna existente estendida; processo público separado com whitelist. Reservas de cache passam pelo Toolkit, sem uma segunda política de capacidade. Cache global 40 GiB e mínimo livre 50 GiB.

## 3. Versão Meta e documentação

Graph API **v26.0**, confirmada na tabela oficial com lançamento em 29/07/2026 e expiração ainda TBD. O guia de versionamento menciona v27.0; não se inferiu disponibilidade apenas de exemplos. A versão configurada é validada explicitamente no código. Revalidar suporte antes da viagem. Fontes e inconsistências: `docs/INSTAGRAM-RESEARCH.md` e `docs/META-LIMITATIONS.md`.

## 4. Autenticação escolhida

Instagram API with Instagram Login, sem necessidade de Página do Facebook. Atende publicação e insights e segue a preferência do pedido. Unified Login é recomendado atualmente pela página geral Meta; Facebook Login adicionaria dependências que não se justificam neste projeto pessoal. OAuth state aleatório, hash no banco, validade de 10 minutos, consumo único; código/token não são exibidos no callback. PKCE não foi anunciado como suportado sem comprovação documental.

## 5. Permissões e credenciais

Solicitadas: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_insights`. **Concedidas na conta real: nenhuma, pois ainda não há conexão.** Concessões retornadas pelo OAuth são registradas como históricas (`liveVerified:false`). Não foi inventado endpoint de introspecção de permissões ou revogação. Validação consulta perfil profissional/token; eventual revogação de uma permissão pode ser percebida na operação oficial correspondente.

Tokens AES-256-GCM com AAD por conta e chave binária externa ao banco. Segredos e chave ficam somente no NAS, com permissões privadas; não foram copiados para este repositório. Desconexão elimina a credencial local; revogação remota deve ser feita em Apps and Websites no Instagram. Renovação apenas para token elegível, não expirado e com idade mínima documentada. Concorrência de renovação/desconexão é protegida por geração de conexão.

## 6. Capacidades

PHOTO, REEL e CAROUSEL de até 20 JPEGs; caption/hashtags, cover/thumbnail e compartilhamento de Reel conforme opções oficiais. Carrosséis mistos estão representados no domínio, mas retornam `CAPABILITY_UNSUPPORTED` nesta implementação. Publicação autônoma bloqueada. Insights suportam métricas reais por tipo; indisponíveis são null. Não há scraping, navegador para publicar, endpoints privados, likes/comments/followers, Postiz ou IA.

## 7. Arquivos criados/alterados

Novos módulos: `publication-contracts`, `publication-db`, `publication-service`, `publication-queue`, `publication-pipeline`, `publication-worker`, `publication-public`, `publication-api`, `publication-cli`, `publication-tools`, `publication-artifacts`, `media-delivery`, `instagram`, `social-accounts`, `social-crypto`. Extensões de `api.ts`, `cli.ts`, Compose e scripts de testes. Wizard `scripts/instagram-setup.sh`. Documentação obrigatória criada/atualizada e plano em `docs/superpowers/plans/2026-12-05-instagram-publisher.md`.

## 8. Containers

Adicionados **publication-worker** e **publication-public**. API atualizada para imagem phase2. Media-worker, PostgreSQL, Redis e os 100 serviços anteriores preservados. Somente o worker de publicação foi reiniciado deliberadamente durante Test Mode para exercitar recuperação. O Tunnel compartilhado não foi reiniciado nem sua configuração ativa alterada.

## 9. Endpoints

Rotas internas `/social/*`, `/publications/*`, `/publishing/*`, `/publication-tools/:tool`, documentadas em `docs/API.md` e OpenAPI autenticada. Porta interna host 127.0.0.1:3181. Processo público na porta loopback 3182: callback OAuth, entrega GET/HEAD por token e páginas legais. Rotas internas retornam 404 nesse processo.

## 10. CLI

`./scripts/stt-social instagram connect/accounts/profile/capabilities/permissions/limits/validate/refresh/disconnect`; `publication validate/dry-run/draft/update/preview/approve/publish/schedule/reschedule/cancel/reject/reconcile/cleanup/status/result/logs/history/insights`; `publishing settings/pause/resume`. Aprovação/publicação requerem confirmação, versão e hash revisados. Horário com offset e timezone IANA entram no plano versionado; reagendamento invalida aprovação.

## 11. Testes e revisão

Evidências NAS em `tests/phase2-*.json` e logs correspondentes. Verificação final: **42/42 testes TypeScript (sem skips), 11/11 de armazenamento, 20/20 cenários PostgreSQL/Redis/BullMQ, 13/13 OAuth com Meta simulada/PostgreSQL real, 14/14 de segurança/API e 8/8 do gateway com foto real MEGA/HTTP**. Nenhuma falha na execução final. A falha inicial de formato do Reel foi preservada no histórico e corrigida explicitamente; não é um teste final reprovado.

Mocks explícitos: HTTP OAuth/Meta, limites/rate-limit, containers falhos/expirados, retorno ambíguo e IDs fictícios em schema PostgreSQL aleatório isolado e removido após o teste. Esses IDs não são publicações reais. Testes com mídia: Rclone/MEGA, download, proveniência, SHA-256, FFmpeg/Sharp, reservas/limpeza, API, worker, PostgreSQL, Redis e BullMQ reais.

Revisão independente corrigiu corrida cancelamento/claim, geração de agenda, limite de tentativas/Retry-After, associação dos artefatos à versão, limpeza retida, persistência de publicação confirmada, finalização sem credenciais, limpeza de UNKNOWN e corrida renovação/desconexão. Testes de regressão cobrem os casos relevantes. Sem reiniciar rede ou containers de terceiros.

## 12. Entrega de mídia

Instagram Login exige URL neste fluxo; o guia atual restringe resumable ao Facebook Login for Business. Gateway com token aleatório de 256 bits, hash no banco, HTTPS configurável, TTL até 24 h, revogação, HEAD, Range, checksum, limite de tamanho/concorrência e logs sem URL/token. Originais não são aceitos: somente saídas COMPLETED com manifesto concordante.

O Reel da Fase 1 tinha `edts/elst`. Sua primeira execução TEST falhou corretamente. `transportRemux:true` autoriza cópia de streams sem recodificação, faststart e remoção da lista de edição. O original e seu SHA permanecem preservados; o transporte tem SHA próprio. Teste FFmpeg comprovou identidade dos pacotes codificados de áudio e vídeo. Derivado existe somente em scratch reservado e é eliminado ao final.

## 13. Resultado do Reel

**TEST_COMPLETED** no job `6eee5b29-5b0d-48fa-9b5b-f745b5ff2b09`, com o Reel sintético de 30 s da Fase 1 e remux explicitamente registrado. Duas tentativas persistidas comprovam retomada após reinício controlado do publication-worker. Fonte: SHA-256 `3f99505425415e737509be0f1c4821c2897e9151bd43c3f783ee33a3b603a86a`, 30.337.671 bytes; transporte: SHA-256 `8da53be00c8d37589054fc66da85fbd54e2951449f84b852d81134bea574786e`, 30.337.607 bytes. Preparação real e chamada final simulada; nenhuma alteração de perfil. Publicação real: **pendente de conta, rota pública, preview com username e autorização específica**.

## 14. Resultado do Photo Dump

**TEST_COMPLETED** no job `281a3779-d18f-465f-a4e3-7e3c22d0edd0`. Cinco JPEGs reais do MEGA, ordem 01–05, inspeção/integridade e limpeza reais. Publicação real: **pendente de autorização própria**, que não será inferida de uma autorização para Reel.

## 15. IDs, links e manifestos

ID remoto Reel: null. Permalink: null. ID remoto carrossel: null. Permalink: null. Nenhuma evidência simulada foi usada como prova de postagem real. Health final: serviço saudável, publicação operacional/configured=false/contas=0/TEST/desabilitada; gateway local disponível, alcance público ainda não validado. Uma falha histórica do primeiro Reel é exibida corretamente no contador failed; zero jobs em execução e zero UNKNOWN. Os manifestos de publicação PUBLISHED só serão enviados a `published/instagram/...` e `system/manifests/publications/...` após confirmação oficial. Vídeos não são duplicados no MEGA. Finalização usa reserva limitada adicional de 1 MiB para manifesto.

## 16. Cache

Execuções TEST e teste real do gateway terminaram com limpeza verificada e liberação de reservas. Estado observado: **0 bytes, zero arquivos, reservas `{}`, zero tokens de entrega ativos e zero jobs pendentes**. NAS com 124.142.977.024 bytes livres (aproximadamente 115,62 GiB). Dados em `tests/phase2-final-validation.json`. Falha de verificação mantém arquivos/reserva; não há remoção forçada. UNKNOWN nunca é republicado: após 24 h e sem URLs ativas, o janitor libera apenas cópias verificáveis. Reconciliação posterior continua possível sem depender dessas cópias.

## 17. Recursos

Limites: publication-worker 0,75 CPU/512 MiB; publication-public 0,5 CPU/384 MiB; API 0,5 CPU/384 MiB. Sem GPU nova, privileged, Docker socket ou porta de banco exposta. Concurrency 1. 49 amostras em 596,6 s: máximo CPU do publication-worker 77,25% de um núcleo; memória máxima observada ~102,2 MiB no worker, ~24,3 MiB no processo público e ~154,2 MiB na API. Load máximo do host 4,384; MemAvailable mínimo ~8,52 GiB. Nenhum problema de estado/health dos serviços preservados nas amostras. Observações delimitadas constam em `tests/phase2-resource-monitor.jsonl`; não representam benchmark de publicação Meta real, teste funcional HTTP de cada serviço ou monitoramento integral de toda a tarefa.

## 18. Serviços e publicação do domínio

Baseline inicial: 104 containers. Novos: dois; final observado: **106**. Os outros **103 containers mantiveram os mesmos IDs e horários de início**, incluindo os 100 serviços anteriores. A API do próprio STT Social foi recriada para atualização; não se afirma continuidade sem qualquer interrupção dessa API. Identidades/início dos outros 103 containers são comparados no resumo final, incluindo os 100 serviços anteriores.

`social.sttsoft.com.br` ainda sem rota ativa. Configuração candidata completa validada no NAS: `state/cloudflared-phase2-candidate.yml`; somente regra adicional para loopback 3182, preservando regras anteriores. Cloudflared está ativo e declara `CanReload=no`. DNS e configuração ativa não foram alterados. Aplicar a rota exige operação no Tunnel compartilhado e aguarda autorização para reiniciá-lo; isso decorre da restrição do pedido de não interromper serviços anteriores.

## 19. Limitações Meta

Conta profissional Business/Creator pública e própria/gerida, app com produto/login correto e configuração humana ainda necessários. Development Mode não torna posts privados. Standard/Advanced Access, App Review e Business Verification dependem do caso; nenhum processo foi submetido. Quotas conflitantes 50/100 aparecem no guia; o motor consulta a conta e usa limite conservador quando config não fornece quota. Não há garantia de idempotência externa: o POST final é registrado uma única vez e resultado ambíguo exige reconciliação, nunca reenvio automático.

## 20. Pendências e estado seguro

1. Autorizar ativação da rota e operação do Tunnel compartilhado; validar HTTPS externo e somente whitelist pública.
2. Configurar app Meta no Dashboard e credenciais pelo wizard oculto no NAS; executar OAuth oficial.
3. Validar username, tipo profissional, concessões, perfil e limites reais.
4. Gerar preview atualizado e solicitar autorização específica para Reel; publicar/confirmar/manifestar somente após essa autorização.
5. Repetir aprovação específica para Photo Dump; consultar insights reais conforme disponíveis.
6. Retornar a TEST e publicação global/por conta desligada após os testes reais.

Estado mantido nesta entrega: **TEST, publicação global desativada, nenhuma conta real conectada, nenhuma publicação agendada automática, nenhuma publicação real autorizada**. Fase 3/IA continua fora do escopo. Configuração, autorização e publicação real não foram declaradas concluídas.
