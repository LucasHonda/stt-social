# STT Social — Relatório técnico da Fase 1

Validação final: **05/12/2026, 14:51:33 — America/Sao_Paulo**.
NAS: `server-i5`, Ubuntu 26.04 LTS. Projeto: `/data/apps/stt-social`.

## 1. Resumo executivo

**Fase 1 concluída nos critérios de aceite solicitados.** O motor processou exclusivamente no NAS cinco vídeos e cinco fotografias sintéticos, produziu o Reel de 30 segundos e o Photo Dump, validou os arquivos e confirmou upload privado ao MEGA por releitura/SHA-256. Nenhum arquivo pessoal foi usado. Não houve implementação de agente IA, Instagram, dashboard, publicação ou dependência operacional do computador pessoal.

API/CLI, PostgreSQL, Redis/BullMQ, providers CPU/Intel e Storage Toolkit estão funcionando. A validação final encontrou cache de arquivos em **0 bytes**, reservas vazias, fila pendente/em execução em **0/0** e health **healthy**. Os 100 containers anteriores foram preservados, com os mesmos IDs e sem reinício durante a tarefa.

## 2. Arquitetura implementada

```mermaid
flowchart LR
  CLI[CLI stt-social] --> API[API NestJS interna]
  API --> PG[(PostgreSQL 17)]
  API --> Q[(Redis 7 / BullMQ)]
  Q --> W[Worker único TypeScript]
  W --> PG
  W --> M[FFmpeg / FFprobe / Sharp]
  M --> I[Intel VAAPI ou CPU]
  W --> S[Storage Toolkit Fase 0]
  S --> MEGA[MEGA privado]
```

Node **24.23.0 LTS**, TypeScript 6.0.3, NestJS 12.6.3, BullMQ 6.7.12, Sharp 0.35.6 e FFmpeg/FFprobe **8.0.1**. Dependências JavaScript fixadas no lockfile. Módulos separados para contratos, caminhos/processos, mídia/imagem, timeline/presets, providers, storage, persistência, filas e interfaces. PySceneDetect não foi introduzido: o filtro FFmpeg detectou os cortes sintéticos e gerou segmentos representativos no teste real, sem justificar uma dependência adicional.

A Fase 0 foi reutilizada, não recriada. Alterações aditivas em storage.py adicionaram reservas compartilhadas, respeito a leases no cleanup, gravação atômica com fsync e tratamento de pai remoto ainda inexistente. Os contratos existentes continuam passando; as credenciais não foram alteradas nem copiadas para o computador pessoal.

## 3. Arquivos criados/alterados

- `src/`: contratos, paths, process, media, image, video-tools, timeline, presets, providers, job-contracts, db, queue, resources, storage, tool-artifacts, pipeline, worker, service, api e cli.
- `infrastructure/Dockerfile.runtime`, `Dockerfile.shaders` e `Dockerfile`; `docker-compose.yml` separado do `compose.yaml` da Fase 0.
- `scripts/media-storage.py`, `media-compose.sh`, `stt-social`; ajustes compatíveis em `storage.py`.
- `tests/`: testes unitários, matriz real, benchmarks, E2E, falhas, fila/API, recuperação, validação da entrega e monitoramento.
- `state/jobs/<UUID>/`: timeline e manifesto; banco preserva pedido, estados, progresso, tentativas, logs, recursos e resultado.
- Documentação: README.md, ARCHITECTURE.md, MEDIA-TOOLKIT.md, TIMELINE-SCHEMA.md, RENDER-PROVIDERS.md, API.md, OPERATIONS.md, BENCHMARKS.md e INSTA360-COMPATIBILITY.md, além deste relatório.
- Configuração privada somente no NAS: `config/media.env`, `internal-api-key`, `rclone.conf`, recibos e ledger de reservas. Nenhum segredo é incluído neste relatório.

## 4. Containers adicionados

| Container | Função | Limites |
|---|---|---|
| stt-social-media-api-1 | API interna/CLI | 0,5 CPU; 384 MiB |
| stt-social-media-media-worker-1 | processamento e storage | 2 CPUs; 2 GiB; concorrência global 1 |
| stt-social-media-postgres-1 | persistência dedicada | 0,5 CPU; 512 MiB |
| stt-social-media-redis-1 | fila dedicada persistente | 0,25 CPU; 192 MiB |

API e worker executam como UID/GID 1000, raiz somente leitura, capabilities removidas, sem privileged ou Docker socket. Worker recebeu apenas renderD128 e grupos reais 991/44, com i965-shaders dentro da imagem. API publicada somente em **127.0.0.1:3181** e exige bearer token interno. Não houve rota Cloudflare nem exposição pública. Rede exclusiva `10.239.44.16/28`, conferida sem sobreposição; imagens/volumes dos outros projetos foram preservados.

## 5. Ferramentas disponíveis

Inspeção (`inspect_media`, `inspect_image`), frames/thumbnails/contact sheets, cenas e análise técnica por heurísticas; trim, merge, crop, resize, rotate, speed, transições, color grade, texto literal, música fornecida, mix e normalização de áudio; operações Sharp de resize/crop/orientação/ajustes/carrossel.

Cada ferramenta valida opções e caminhos, opera em cópias de cache e preserva fontes. Nenhum comando shell/FFmpeg arbitrário é aceito. Presets Travel Cinematic, Travel Dynamic, Documentary, Photo Dump e Minimal são declarativos; exemplos e parâmetros estão em MEDIA-TOOLKIT.md. Música de teste foi gerada como sinal sintético; não foram incorporadas músicas protegidas.

## 6. API e CLI

```text
GET /health
GET /media/capabilities
GET /media/providers
POST /media/inspect
POST /media/analyze
POST /media/frames
POST /media/scenes
POST /media/tools/:tool
POST /timelines/validate
POST /timelines/dry-run
POST /renders/reel
POST /renders/carousel
GET /jobs
GET /jobs/:id
GET /jobs/:id/logs
GET /jobs/:id/result
POST /jobs/:id/cancel
POST /jobs/:id/retry
POST /jobs/:id/cleanup
GET /openapi.json
GET /docs
```

Contratos versionados, autenticação, validação, erros padronizados, paginação, correlation IDs e idempotência. OpenAPI contém o schema Timeline gerado do validador. Dry-run informa explicitamente que integridade e duração das fontes são verificadas pelo worker.

CLI no NAS: `scripts/stt-social capabilities`, `timeline validate/dry-run --file`, `render --file --wait`, `carousel --file --wait`, `inspect/frames/scenes --source mega:...` e `jobs list/status/logs/result/cancel/retry/cleanup`. Capabilities, validação, render e carrossel foram exercitados pela CLI real; submissão idempotente retornou os mesmos jobs/arquivos.

## 7. Benchmarks CPU versus VAAPI

Fontes **sintéticas**, 8 Mb/s, mesmo tamanho/FPS/duração. Os valores abaixo são de encode, não do pipeline editorial com efeitos.

| Cenário | CPU libx264 veryfast | Intel h264_vaapi | Razão CPU/Intel |
|---|---:|---:|---:|
| 1080×1920, 30 FPS, 30 s | 17.543 s | 6.512 s | 2.69× |
| 1080×1920, 30 FPS, 60 s | 32.598 s | 13.524 s | 2.41× |
| 1080×1920, 60 FPS, 60 s | 57.626 s | 25.561 s | 2.25× |
| 2160×3840, 30 FPS, 30 s | 53.161 s | 22.570 s | 2.36× |

SSIM, FPS, speed, CPU média/máxima, RSS e tamanho estão em BENCHMARKS.md e no JSON. Oito de oito cenários passaram, inclusive 4K vertical. Decode + scale_vaapi + encode também foram comprovados em teste real do provider. GPU indisponível foi simulada pela ausência do dispositivo em um container; o fallback efetivamente renderizou e validou com libx264.

O Reel completo com CPU filters, quatro crossfades, cor e texto levou **82,372 s** para renderizar 30 s com encode Intel (10,93 FPS / 0,364×). É uma carga diferente do benchmark sem efeitos. O tempo global do teste inclui falhas deliberadas, retries, downloads, análises, verificações remotas e limpeza; não deve ser apresentado como latência normal de produção.

## 8. Recursos consumidos

- Monitoramento: 259 amostras ao longo de 49.3 minutos.
- Maior CPU observada do container worker: 197.84% de um núcleo; maior memória amostrada: 2048.00 MiB.
- Maior load1 observado: 6.52; menor MemAvailable do NAS: 6.71 GiB.
- Espaço livre do NAS na validação: 125,315,563,520 bytes (116.71 GiB).
- MEGA livre no health: 474,627,599,600 bytes (442.03 GiB).

GPU percentual/memória: não mensuráveis sem privilégios nesta execução; contadores busy/debug não estavam legíveis e perf_event_paranoid=4. Foram registrados null/indisponível, sem inventar números. CPU/RSS dos processos FFmpeg e amostras do container são métricas distintas, descritas nos documentos.

## 9. Testes aprovados e falhas corrigidas

| Grupo | Resultado final |
|---|---|
| TypeScript / mídia real no container | 19/19, sem skips |
| Storage Toolkit, incluindo regressões da Fase 0 | 11/11 |
| Matriz multimídia real no NAS | 77 casos aprovados |
| Hardware sintético CPU/Intel | 8/8 cenários |
| Reel e Photo Dump ponta a ponta no MEGA | aprovados |
| Cancelamento durante FFmpeg e restart isolado | aprovados, fontes preservadas |
| Upload divergente + retry | recusa sem sobrescrita; recuperação aprovada |
| Fonte ausente e mídia inválida | falhas esperadas, sem fallback indevido |
| Reservas simultâneas de 25 GiB | apenas uma aceita, outra código 4 |
| Espaço insuficiente e quota/retentativas simulados | recusa/backoff de três tentativas aprovados |
| Limpeza Fase 0 versus lease ativo | preservou entradas do worker |
| Parcial órfão de 1 KiB | recuperado só após validação do prefixo da fonte íntegra |
| Admissão concorrente/fila/prioridade | 20 aceitos; 21º HTTP 503; ordem de prioridade real |
| Checkpoint após publicação verificada | recuperou sem reencode nem alterar hashes |
| Entrega JPEG baixada do MEGA | cinco sRGB 1080×1350, sem EXIF/XMP/orientação; SHA-256 confirmado |
| Health e constraints dos containers | aprovados |

Falhas encontradas e corrigidas: i965 dfsg listava encode mas abortava (substituído somente no container pela variante shaders); flags globais de cor eram incompatíveis com o caminho totalmente VAAPI no FFmpeg 8 (usados parâmetros de cor do scale_vaapi); erro de dispositivo incluía também “Invalid argument” e inicialmente impedia o fallback (classificação corrigida sem mascarar filtros/mídia inválidos); persistência de arrays JSON e recuperação/atomicidade de checkpoints/ledger foram corrigidas e revalidadas. O teste de rotação foi corrigido para gerar matriz real com -display_rotation, em vez de supor que uma tag ignorada estivesse presente.

Jobs FAILED/CANCELLED de teste são registros deliberados de auditoria; não são pendências operacionais. Nenhum teste obrigatório ficou reprovado ao final. Limite real de tráfego do MEGA não foi forçado: a falha de quota é simulada e identificada como tal, sem interromper rede real ou exceder quota paga.

## 10. Reel produzido

```text
stt-mega:STT-Social/rendered/reels/phase-1-demo/
  reel.mp4
  thumbnail.jpg
  timeline.json
  manifest.json
```

Job `3d31e335-4750-4dbf-a7d3-011e823e91fc`. Reel: **1080×1920, 30 FPS, H.264 High/yuv420p, MP4 fast start, AAC estéreo 48 kHz, 30,000 s**, tolerância de validação ±0,15 s. Tamanho 30.337.671 bytes. SHA-256:

`3f99505425415e737509be0f1c4821c2897e9151bd43c3f783ee33a3b603a86a`

Arquivo integral decodificado durante validação; análise técnica não encontrou segmentos pretos inesperados que violassem a política. Thumbnail inspecionada visualmente, texto de abertura presente. A cópia local de entrega tem o mesmo hash confirmado no MEGA. A matriz de cor observada é BT.709; primárias/transferência não foram explicitadas pelo i965 neste encode. O padrão é SDR 8 bit e não há promessa de tonemapping HDR.

## 11. Photo Dump produzido

```text
stt-mega:STT-Social/rendered/carousels/phase-1-demo/
  01.jpg
  02.jpg
  03.jpg
  04.jpg
  05.jpg
  manifest.json
```

Job `69833c18-808f-49ac-afa8-9087f193c587`. Cinco JPEGs **1080×1350, sRGB**, ordem explícita, orientação aplicada, sem EXIF/XMP/GPS na saída. Todos foram baixados novamente do MEGA, decodificados e comparados aos hashes do manifesto. Contact sheet inspecionada: enquadramento preservado, sem deformar proporções. As orientações sintéticas são respeitadas conforme os metadados; não há correção semântica por IA.

## 12. Estado final do cache

**0 bytes de arquivos e reservations.json vazio**, na observação final. Limite 40 GiB; piso livre 50 GiB. Limpeza só removeu fontes locais após confirmação remota, outputs após upload validado e derivados descartáveis de jobs próprios. Um parcial conhecido foi validado como prefixo da cópia íntegra e removido; arquivos desconhecidos/corrompidos continuam protegidos pela política, sem descarte forçado.

Uma sonda de health interrompida foi transferida e verificada antes da remoção local; seu objeto remoto órfão foi identificado pelo SHA-256 exclusivo e excluído de forma específica. Não houve limpeza global. Probes periódicos podem usar transitoriamente 128 bytes e os diretórios vazios permanecem. Fixtures sintéticas remotas foram mantidas em library/phase1-synthetic-fixtures para reprodução dos testes; não são conteúdo pessoal.

## 13. Serviços existentes

**100 containers anteriores preservados; 104 em execução após adicionar os quatro desta fase.** Mesmos IDs, sem reinício dos anteriores, sem problemas de health detectados nas amostras. Sem reboot do NAS, sem Docker prune, sem alteração de rede/driver/credenciais dos outros serviços. Não foram executados testes funcionais/latência individuais de cada um dos 100 aplicativos.

## 14. Limitações conhecidas

- Sem gravação real de Insta360 GO 3S: compatibilidade de câmera/firmware/modos permanece pendente. FreeFrame/FlowState/Horizon Lock e processamento proprietário exigem exportação oficial quando necessários; MP4 sozinho não comprova que esses efeitos foram aplicados.
- HDR identificado é recusado; não há tonemapping proprietário/automático. Tags de primárias/transferência do encode i965 observado não foram explicitadas pelo FFprobe.
- SSIM foi medido em amostras sintéticas; qualidade artística, estabilização e percepção humana não são inferidas. Heurísticas e SHA-256 exato não substituem análise perceptual de duplicatas.
- Efeitos complexos permanecem em CPU, com encode Intel; o caminho completo GPU é restrito a operações comprovadamente compatíveis.
- MEGA não fornece hashes remotos compatíveis neste backend. Releituras e pausas entre logins aumentam a latência; saldo de tráfego não está disponível em about.
- O worker chegou ao limite configurado de 2 GiB em amostra de memória; manter concorrência 1 e medir novos grafos/resoluções antes de elevar a carga.
- Watchdog de espaço é amostrado a cada segundo, não quota rígida de filesystem; falhas/cancelamentos podem reter cache não verificado para revisão segura. Não há exclusão automática de originais ou override de descarte.
- Não houve teste de restauração completa de backup nem desligamento/reboot do NAS; recuperação do worker, da fila e de checkpoints foi testada sem afetar os demais serviços.

## 15. Próxima fase e operação

Validar arquivos reais explicitamente autorizados da GO 3S/exportador oficial antes de prometer compatibilidade de produção com a câmera. Excluir o dataset sintético da futura curadoria. Avaliar agrupamento de operações MEGA para reduzir logins sem perder verificação; considerar ensaio de backup/restauração isolado. O agente futuro deve consumir os contratos JSON/API, sem gerar shell/FFmpeg arbitrário.

Como executar, usar presets, interpretar logs, recuperar jobs, renovar acesso e fazer rollback está nos documentos de operação. Nenhuma integração social ou agente IA foi iniciado nesta fase.

Imagem final do worker: `sha256:23e19e4bcd9b14efe3b9f6ced94462de1afd458d0a387449b5cd74cc8c359632`.

Evidências principais: phase1-final-validation.json, phase1-e2e.json, phase1-api-final.json, phase1-hardware-benchmark.json, phase1-provider-hardware.json, phase1-media-matrix.json, phase1-delivery-validation.json, phase1-storage-resilience.json, phase1-resource-summary.json e logs de testes/monitoramento em tests/. Nenhuma credencial foi incluída nesses artefatos.
