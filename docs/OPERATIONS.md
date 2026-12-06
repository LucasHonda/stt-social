# Operação — Fase 1

Execute no diretório do projeto no NAS. `scripts/media-compose.sh` sempre seleciona `docker-compose.yml` e `config/media.env`; preserve `compose.yaml` e scripts da Fase 0. Não execute `docker compose down` sem conferir qual projeto/arquivo está selecionado.

## Preparação e inicialização

Pré-requisitos: Storage Toolkit da Fase 0 autenticado e saudável; Docker/Compose; dispositivo render acessível ao UID 1000 e grupos confirmados 991/44; espaço para cache e piso livre configurados. `config/media.env` deve fornecer DATABASE_URL, POSTGRES_PASSWORD, REDIS_HOST/REDIS_PASSWORD e demais overrides de política. `config/internal-api-key` contém token interno aleatório com pelo menos 32 caracteres. Proteja arquivos de segredo com acesso restrito; não os versione nem imprima.

A imagem depende da base local `stt-social-runtime:phase1-shaders`. Build explícito:

```bash
docker build -f infrastructure/Dockerfile.runtime -t stt-social-runtime:phase1 .
docker build -f infrastructure/Dockerfile.shaders -t stt-social-runtime:phase1-shaders .
docker build -f infrastructure/Dockerfile -t stt-social-engine:phase1 .
scripts/media-compose.sh up -d
scripts/media-compose.sh ps
scripts/stt-social health
scripts/stt-social capabilities
```

Builds apt usam repositório Ubuntu corrente; registre versões/digest da imagem usada para reproduzir benchmarks. API publica somente loopback 3181; PostgreSQL e Redis não publicam portas. Não há Tunnel nem necessidade de acesso pelo computador pessoal.

## CLI

O wrapper executa Node dentro do container API, com token por arquivo e URL interna padrão 3180. Arquivos passados com `--file` precisam existir dentro do container; use o cache montado. O exemplo abaixo pressupõe JSON salvo em `cache/requests/` no NAS. Diretórios de pedido externos a processing também contam no uso do cache e não são limpos pelo job.

```bash
scripts/stt-social inspect --source mega:library/test/video.mp4 --wait
scripts/stt-social frames --source mega:library/test/video.mp4 --interval 5 --max-frames 6 --wait
scripts/stt-social scenes --source mega:library/test/video.mp4 --wait
scripts/stt-social timeline validate --file /data/apps/stt-social/cache/requests/timeline.json
scripts/stt-social timeline dry-run --file /data/apps/stt-social/cache/requests/timeline.json
scripts/stt-social render --file /data/apps/stt-social/cache/requests/timeline.json --key demo-reel-v1 --wait
scripts/stt-social carousel --file /data/apps/stt-social/cache/requests/carousel.json --key demo-carousel-v1 --wait
scripts/stt-social jobs list --limit 20 --offset 0
scripts/stt-social jobs status --id JOB_UUID
scripts/stt-social jobs logs --id JOB_UUID
scripts/stt-social jobs result --id JOB_UUID
scripts/stt-social jobs cancel --id JOB_UUID
scripts/stt-social jobs retry --id JOB_UUID --wait
scripts/stt-social jobs cleanup --id JOB_UUID
```

`--wait` consulta a cada segundo, timeout padrão 3600 s (override `--timeout` em segundos); timeout da CLI não cancela job. Estado/progresso vai para stderr, JSON final para stdout. FAILED/CANCELLED termina com código 1. `tool <nome> --file <pedido.json>` permite as demais ferramentas. Veja API.md para exemplos dos arquivos. Não use fontes pessoais sem autorização; fixtures sintéticas não comprovam compatibilidade de câmera.

## Saúde, logs e recursos

```bash
scripts/media-compose.sh logs --tail 100 api media-worker
scripts/storage-health.sh
scripts/storage-cache-cleanup.sh
```

O health de storage cria, verifica e remove sua própria sonda remota; é uma operação real. Logs Node são JSON com jobId/state e eventos; DB conserva eventos por job e correlation ID de submissão. Progresso FFmpeg pode cair/reiniciar em retry. `state/jobs/<uuid>/` conserva manifesto e timeline. Manifesto lista hashes/tamanhos e caminhos remotos; result da API não é download de arquivo.

Worker é limitado a 2 CPU/2 GiB e concorrência 1. Load >6 ou memória disponível <2 GiB recusa novo trabalho como BACKPRESSURE; limite padrão de 20 registros QUEUED, contado atomicamente no PostgreSQL. Redis noeviction evita expulsão silenciosa de jobs, mas falta de memória pode rejeitar comandos. Não há endpoint de pause/resume nem suspensão por carga de processo ativo. Watchdog de disco a cada 1 s aborta ao exceder orçamento ou piso livre do storage.json; amostragem permite overshoot transitório e não substitui quota rígida. Saúde degraded com worker vivo pode indicar storage stale, erro MEGA ou provider indisponível. Snapshot providers da API é atualizado a cada 60 s com probes reais; probes do render usam cache de até 60 s. Consulta local de cache não espera o lock de transferência.

## Recuperação e cache retido

Em falha, consulte error/logs antes de retry. Falhas recuperáveis têm até três tentativas por ciclo; retry explícito zera attempts_since_retry e mantém attempts total; erro de timeline ou mídia exige corrigir o pedido e submeter novo job/chave/prefixo. Retry reutiliza o destino e valida conteúdo remoto existente. Não apague destino remoto para forçar upload.

Cancelamento é cooperativo; cache/reserva pode permanecer por segurança. Depois de corrigir causa, retry pode reaproveitar arquivos existentes. `config/reservations.json` contabiliza reservas sob lock do toolkit: não edite enquanto processos estiverem ativos. Não existe limpeza automática de reservas órfãs. Use jobs cleanup para job terminal e sem tentativa ativa: um claim maintenance impede retry concorrente. Não é descarte forçado; a limpeza da Fase 0 remove apenas arquivos com recibos remotamente confirmados e ignora arquivos reservados por outros jobs. A ponte de mídia recupera parciais somente quando confirmados como prefixos de um original completo verificado; parciais desconhecidos ou corruptos permanecem. Arquivos sem recibo exigem revisão administrativa individual, preservando dados até confirmar que são derivados descartáveis. O comando retorna retained e released; primário não verificado ou parcial divergente continua retido e mantém reserva. Falha de verificação recusa remoção; não há override público. Scratch derivado descartável é removido. Não altera status terminal nem destinos remotos. Sem registro de reserva, retorna released:true sem varredura. Nunca remova toda a pasta cache para liberar espaço sem essa revisão.

```bash
scripts/media-compose.sh restart media-worker
```

Reinício isolado permite reconciliação banco/fila e recuperação stalled; observe estado real após reiniciar. A janela entre commit PostgreSQL e queue.add pode deixar pedido QUEUED sem item Redis; a reconciliação automática de 15 s ou reenvio idempotente recupera o item. Shutdown gracioso desconta a tentativa interrompida do contador no banco. Cancelar durante upload pode deixar conjunto remoto parcial, com manifesto local/recibos para revisão; originais são preservados.

## Backup e rollback

Faça backup PostgreSQL, volumes Redis e `state/`, além de configuração não sensível e cópias protegidas das credenciais. Consistência de fila/banco requer procedimento coordenado; não há backup automático implementado. Não copie credenciais para o MEGA como artefato de job.

Para rollback operacional da Fase 1, interrompa somente seus serviços, preservando volumes e dados:

```bash
scripts/media-compose.sh stop api media-worker postgres redis
```

Para removê-los após inspeção, `scripts/media-compose.sh down` sem `-v` preserva volumes. Não execute purge/sync/exclusão remota. A Fase 0 continua disponível via seus wrappers e `compose.yaml`. Restaure imagem anterior e configuração compatível; migração atual é aditiva, não oferece downgrade automático. Não altere containers de outros projetos nem driver do host.

## Evidências e limites

Consulte BENCHMARKS.md e RELATORIO-FASE-1.md para execuções efetivamente concluídas e artefatos. Hardware sintético não substitui inspeção visual/auditiva e câmera real. A implementação não inclui estabilização proprietária, HDR tonemapping explícito, métricas perceptuais de duplicidade, telemetria GPU permanente ou garantia de cache por filesystem quota. Tempo/RSS no manifesto não mede pico integral de FFmpeg/Sharp. Nenhuma conclusão E2E deve ser inferida deste manual.



## Recuperação de publicação já verificada

Se o worker cair entre a limpeza e a gravação de COMPLETED, o resultado persistido comprova que os uploads já foram verificados. A recuperação conclui apenas cleanup/commit, preservando os hashes e evitando novo render/manifesto. Esse checkpoint foi exercitado no banco e na fila reais. As reservas, recibos e timestamp de pacing usam arquivo temporário, fsync e substituição atômica; não edite esses arquivos com processos ativos.
# Operação da Fase 2

Use os helpers `./scripts/media-compose.sh` e `./scripts/stt-social` no NAS. A API interna permanece em 127.0.0.1:3181; publicação pública limitada a 127.0.0.1:3182 depende do Tunnel. Não publique a porta interna nem use o Compose da Fase 0 para administrar os workers.

```bash
./scripts/stt-social publishing settings
./scripts/stt-social publishing pause
./scripts/stt-social publication status --id PUBLICATION_UUID
./scripts/stt-social publication logs --id PUBLICATION_UUID
./scripts/stt-social publication reconcile --id PUBLICATION_UUID
./scripts/stt-social publication cleanup --id PUBLICATION_UUID
```

`reconcile` não republica. Se há ID remoto reconhecido, consulta e finaliza; sem ID confiável mantém UNKNOWN para verificação humana. UNKNOWN perde URLs/cache verificável após 24 h sem tokens ativos. Falhas antes do envio final têm até três tentativas, com backoff/jitter e Retry-After; nenhum retry do POST final. Cache retido por checksum divergente é reportado e não apagado à força. Agendamentos alterados geram nova versão e exigem nova aprovação. Publicações confirmadas retomam apenas manifesto/limpeza, mesmo se a conta for desconectada.

Depois de qualquer teste real autorizado, restaure:

```bash
./scripts/stt-social publishing pause
./scripts/stt-social publishing resume --mode TEST --confirm
```

Rollback: pause globalmente; interrompa somente publication-worker/publication-public; restaure a imagem anterior da API (`stt-social-engine:phase1`). As migrações são aditivas e não devem ser removidas durante rollback. Preserve volumes, chave de criptografia, banco, credenciais e ledger de cache. A configuração anterior do Tunnel deve ser restaurada apenas se a nova rota tiver sido aplicada e com autorização para sua operação compartilhada. Não faça prune, remoção de volumes, limpeza de MEGA ou restart de outros serviços.

