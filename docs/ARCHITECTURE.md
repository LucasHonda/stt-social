# Arquitetura da Fase 1

A Fase 1 acrescenta um motor de mídia interno ao Storage Toolkit da Fase 0. Não contém agente, publicação Instagram, dashboard ou dependência de GPU externa. O código fica em `src/`, com módulos TypeScript pequenos em vez de monorepo.

## Componentes e persistência

- `api.ts`: NestJS 12, autenticação Bearer global, validação Zod e documentação Swagger. Porta 3180 no container, publicada exclusivamente em `127.0.0.1:3181` no NAS.
- `service.ts` / `db.ts`: PostgreSQL 17 é a autoridade dos pedidos, estados, logs, timelines originais e resultados. Migrações aditivas usam transação e advisory lock. `media_runtime` mantém snapshots de saúde.
- `queue.ts` / `worker.ts`: Redis 7 com AOF, BullMQ 6, uma fila `stt-social-media`, nomes `media.reel`, `media.carousel`, `media.tool`. Etapas não são filas separadas. Concorrência local e global 1.
- `pipeline.ts`: valida, consulta tamanho remoto, reserva cache, baixa, verifica e inspeciona entradas, analisa, renderiza, valida saída, publica, confirma integridade e limpa.
- `timeline.ts` / `providers.ts`: schema 1.0, plano determinístico e compilação para argumentos estruturados FFmpeg. O grafo complexo executa decode/filtros em CPU e encode H.264 Intel. Um caminho estreito usa decode+scale+encode VAAPI: um clip H.264/HEVC 8-bit, SAR 1:1, sem rotação/HDR, mesma proporção, velocidade 1, sem overlays, música ou cor. O manifesto registra as etapas efetivas; suporte em código não comprova todo perfil de entrada.
- `media.ts`, `video-tools.ts`, `image.ts`: FFprobe/FFmpeg e Sharp; detecção de cenas usa FFmpeg, sem PySceneDetect ou IA.
- `storage.ts` → `scripts/media-storage.py` → `scripts/storage.py`: ponte JSON por stdin, reutilizando Rclone, política, recibos e verificação SHA-256 da Fase 0.

Imagem: Ubuntu 26.04, Node 24 e FFmpeg 8.0.1 observado no ambiente. O driver livre i965 inicial falhou em encode com assertion `mfc_context`; a variante oficial Ubuntu `i965-va-driver-shaders`, instalada somente na imagem, resolveu o teste. Não houve troca de driver do host. Veja resultados e ressalvas em `BENCHMARKS.md` e no relatório da fase.

Quatro containers dedicados: API, worker, PostgreSQL e Redis. Compose separado da Fase 0; rede `10.239.44.16/28`. API e worker compartilham imagem/volumes; só o worker recebe `/dev/dri/renderD128`, grupos 991/44. Executam como 1000:1000, raiz somente leitura, sem capabilities, socket Docker ou privileged. Config/cache/state/logs possuem mounts de escrita necessários; a credencial Rclone e token são montados somente leitura. PostgreSQL e Redis usam volumes próprios.

## Jobs e idempotência

`media_jobs` guarda UUID, pedido normalizado, hash canônico SHA-256, chave única de idempotência, prefixo remoto único, prioridade, correlation ID, estados, tentativas, cancelamento, providers, timestamps, erro, resultado e recursos. Sem chave explícita, o próprio hash identifica o pedido: reenviar conteúdo igual retorna o mesmo job. Chave reutilizada com conteúdo diferente ou prefixo já ocupado retorna conflito; não sobrescreve outro job. A prioridade é 1–100 (menor número primeiro), padrão 10.

Estados possíveis: QUEUED, PREPARING, DOWNLOADING, INSPECTING, ANALYZING, RENDERING, VALIDATING, UPLOADING, COMPLETED, FAILED, CANCELLED. Estados podem repetir por fonte/tentativa; nem todo tipo passa por todos. CLEANUP é evento de log, não estado. Progresso de render vem de `-progress` do FFmpeg e pode ser nulo fora dessa etapa; não representa percentual global do fluxo.

Fila: até três tentativas automáticas para erros marcados recuperáveis, backoff exponencial a partir de 5 s. Erros de contrato/mídia não têm retry automático. Job concluído fica no Redis até 7 dias/1000 itens e falho até 30 dias/1000; histórico PostgreSQL não é apagado automaticamente. Retry manual só aceita FAILED/CANCELLED sem manutenção/execução ativa, com claim atômico no banco; reutiliza ID/prefixo e limpa flag de cancelamento/erro. Preserva attempts total e zera attempts_since_retry, iniciando novo ciclo limitado a três tentativas. Upload existente é aceito apenas após verificação do conteúdo.

Cancelamento de aguardando remove item da fila; ativo recebe flag no banco, consultada a cada 500 ms. Abort encerra grupo de subprocessos com TERM e escalada KILL após 3 s. Falhas transitórias da consulta de cancelamento geram evento cancel_poll_unavailable e a consulta continua. Shutdown também aborta ativos e os marca QUEUED para recuperação, descontando a tentativa interrompida do contador PostgreSQL. BullMQ usa lock 30 s, verificação stalled 15 s e até três stalls. No início e a cada 15 s, o worker reconcilia registros não terminais com Redis, recriando item ausente ou terminal inconsistente. Reenvio idempotente também tenta garantir enfileiramento. Não é transação distribuída entre banco e Redis: submissão pode persistir no banco e falhar antes de entrar na fila, sendo recuperada pela reconciliação.

## Cache e segurança de dados

Cada job usa `cache/processing/<uuid>/{inputs,outputs,scratch}`. Reserva = `3 × bytes de entrada + 3 × saída estimada + trabalho estimado`; ferramentas/carrossel usam 512 MiB adicionais em vez da estimativa da timeline. `config/reservations.json` é protegido pelo mesmo `flock` exclusivo `config/toolkit.lock` das operações de storage. Capacidade soma uso real e saldo reservado de outros jobs, respeitando cache 40 GiB e piso livre 50 GiB da configuração. Transferências do próprio job também verificam orçamento. Um watchdog a cada 1 s soma arquivos do job e consulta espaço livre: aborta se exceder orçamento ou minimumFreeBytes de config/storage.json; falha de monitoramento também aborta. Há janela de amostragem, portanto não é quota rígida de filesystem.

Download e upload passam pelo toolkit, com releitura remota e SHA-256. Limpeza de inputs/outputs exige recibo e revalidação remota; somente scratch derivado pode ser descartado sem upload. O toolkit da Fase 0 ignora arquivos dentro de reservas de outros jobs. A ponte pode remover parciais apenas se forem prefixos byte a byte do arquivo completo com hash/recibo válido e nova verificação remota; parciais desconhecidos ou divergentes permanecem. Reserva só é liberada quando não há arquivos restantes. Falha/cancelamento retém dados e reserva para recuperação; não existe reaper automático de órfãos. Diretórios vazios podem permanecer. Nunca limpar originais remotos.

Manifesto e timeline são copiados em `state/jobs/<id>/`; outputs ficam no MEGA sob prefixo exclusivo. Ferramentas publicam somente artefatos explicitamente referenciados no resultado, com nomes artifact-NN e referências reescritas para caminhos remotos duráveis. Um checkpoint mantém a lista de outputs para retry; arquivos scratch não retornados não são publicados. Fontes aceitam somente caminhos relativos sob inbox/library/assets/rendered, sem traversal/symlinks/remote arbitrário. FFmpeg recebe argv, nunca shell produzido pelo cliente; textos são arquivos gerados.

## Limites observáveis

Admissão verifica load de 1 minuto (máximo padrão 6), MemAvailable (mínimo 2 GiB) e registros PostgreSQL QUEUED (limite padrão 20). Contagem e inserção usam transação e advisory lock, serializando submissões novas. Não pausa render já ativo por carga; o watchdog de disco pode abortá-lo. Limites Docker: worker 2 CPU/2 GiB, API 0,5 CPU/384 MiB, PostgreSQL 0,5 CPU/512 MiB, Redis 0,25 CPU/192 MiB. Recursos em manifestos são tempo decorrido e RSS do processo Node, não pico total de filhos/GPU.

Health agrega DB/Redis, heartbeat worker (<30 s), storage (<420 s), cache e providers. Storage é sondado a cada 300 s e heartbeat a cada 5 s. Providers são atualizados por probes reais a cada 60 s; tools mantém versões observadas no início do worker. O provider usado no render também usa cache interno de probe de 60 s. Status local de cache não adquire lock de transferência e pode representar leitura concorrente. API saudável não comprova toda combinação de mídia nem substitui E2E. HDR não possui tonemapping explícito; validação final confere FPS (tolerância 0,01), yuv420p, geometria, H.264, áudio e duração (tolerância 0,15 s), mas não valida gamut. Evidências de execução pertencem ao relatório, não são inferidas da existência do código.


Limpeza manual: POST /jobs/:id/cleanup exige job terminal sem item ativo no BullMQ e adquire maintenance via claim atômico no banco, bloqueando retry concorrente. Remove somente primários com recibo/hash e verificação remota, parciais prefixos confirmados e scratch descartável. Retorna retained e released; arquivos primários sem comprovação e parciais divergentes permanecem, assim como reserva enquanto restarem arquivos. Falha de verificação recusa a limpeza; não há descarte forçado público. Não altera o estado terminal nem apaga artefatos remotos. Sem registro de reserva, responde released:true sem varrer diretório. Não há reaper automático.

# Extensão da Fase 2

`publication-service.ts` mantém rascunhos, versões, SHA-256 fixados das fontes, aprovações por versão/hash/modo, agendamentos UTC/IANA e suspensão persistente. `publication-pipeline.ts` usa uma fila BullMQ distinta, advisory locks por publicação, checkpoints de containers e um registro único anterior à chamada final. Resposta ambígua é PUBLICATION_UNKNOWN, sem reenvio automático. `instagram.ts` encapsula HTTP oficial v26.0; `social-accounts.ts` mantém OAuth e tokens AES-256-GCM com chave fora do banco.

Dois serviços novos: publication-worker (0,75 CPU/512 MiB, concorrência 1) e publication-public (0,5 CPU/384 MiB). Ambos sem GPU. PostgreSQL, Redis e media-worker são os mesmos. A API foi atualizada na porta loopback 3181. O processo público na porta loopback 3182 contém somente callback OAuth, entrega opaca e páginas legais; não encaminha para a API interna.

Mídia selecionada precisa existir no resultado COMPLETED e no manifesto persistido de um job de mídia. O Toolkit reserva o mesmo cache global 40 GiB/50 GiB livres, baixa, verifica e limpa. URLs temporárias têm tokens aleatórios de 256 bits, hash no banco, expiração/revogação e suporte HEAD/Range. Somente inputs preparados e o caminho exato de transporte derivado podem ser servidos. Remux sem recodificação exige `transportRemux:true`, preserva a fonte e registra hashes distintos. Manifestos finais usam reserva adicional limitada a 1 MiB e referências às fontes, sem duplicar vídeos no MEGA.

O domínio futuro é `social.sttsoft.com.br`. A configuração candidata do Tunnel foi validada separadamente; não foi aplicada ou reiniciada durante a preparação. Consulte o relatório para estado atual, resultados e bloqueios.

