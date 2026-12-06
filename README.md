# STT Social — Fase 0

Integração NAS → Rclone → MEGA, sem montagem remota. O MEGA guarda os originais;
`/data/apps/stt-social/cache` contém somente arquivos temporários. Nenhum serviço
permanente é necessário. Tudo funciona no NAS sem depender do computador pessoal.

## Arquivos e dependências

- NAS: `/data/apps/stt-social`, pertencente a `honda` (UID/GID 1000).
- `bin/rclone`: versão oficial 1.76.0, SHA-256 conferido com o manifesto oficial.
  O `/usr/bin/rclone` preexistente foi preservado.
- Python 3, Bash, Docker e Compose já existentes.
- `config/rclone.conf`: credencial isolada; diretório 700, arquivo 600.
- `config/storage.json`: política configurável; `config/receipts.json`: recibos
  locais de integridade; `logs/storage.jsonl`: eventos sem credenciais.
- `scripts/storage.py`: implementação compartilhada dos comandos `.sh`.
- `tests/`: testes e relatórios JSON reais; `compose.yaml`: container descartável.

Não versione a configuração de autenticação. A ofuscação de senha do Rclone não
substitui criptografia em repouso. Proteja backups do arquivo e o acesso ao NAS.

## Política e uso

Configuração inicial: cache 40 GiB, reserva livre 50 GiB, até duas transferências
Rclone, processamento futuro com concorrência 1. O toolkit serializa operações
para contabilização segura de espaço e para limitar logins MEGA. A concorrência
de processamento fica registrada para o futuro worker; nenhum processador de
mídia é implementado nesta fase.

Execute no NAS, dentro de `/data/apps/stt-social`:

```bash
scripts/storage-health.sh
scripts/storage-list.sh
scripts/storage-list.sh 'inbox/photos'
scripts/storage-upload.sh 'uploads/foto Itália.jpg' 'inbox/photos/foto Itália.jpg'
scripts/storage-download.sh 'inbox/photos/foto Itália.jpg' 'downloads/foto Itália.jpg'
scripts/storage-verify.sh 'downloads/foto Itália.jpg' 'inbox/photos/foto Itália.jpg'
scripts/storage-cache-cleanup.sh
scripts/storage-benchmark.sh
```

Os caminhos locais são relativos a `cache/`; os remotos são relativos a
`stt-mega:STT-Social/`. Caminhos absolutos, `..`, componentes vazios e symlinks
são recusados. Upload existente só é aceito se a releitura confirmar SHA-256;
conteúdo divergente e nomes duplicados no MEGA causam erro sem sobrescrita.
Downloads são gravados em arquivos parciais e renomeados após verificação.
Parciais de transferências interrompidas permanecem para análise manual.

A limpeza remove somente arquivos com recibo válido e SHA-256 local intacto,
após nova verificação por download do remoto. Não remove originais remotos.
Ela é manual: não há cron de exclusão. Sem espaço para verificar, a limpeza
falha preservando os dados. Não use o toolkit simultaneamente com processos
que escrevam diretamente em seus arquivos de cache ou no mesmo destino remoto.

Timeout total por tentativa: `timeoutSeconds` no JSON (padrão 900 s); até três
tentativas com backoff; timeout de inatividade 60 s e conexão 15 s. Overrides
para testes: `STT_TIMEOUT_SECONDS`, `STT_CACHE_LIMIT_BYTES`, `STT_MIN_FREE_BYTES`.
O tamanho do cache inclui parciais. Uma verificação reserva espaço para uma
segunda cópia. A pasta `tests/` contém relatórios, não mídia de processamento.

Exit codes: 0 sucesso; 1 erro local; 2 argumento/caminho inválido; 3 não
encontrado; 4 política de capacidade; 5 falha de conexão/autenticação/timeout;
6 falha de integridade ou duplicidade. JSON de resultado em stdout e eventos
estruturados em stderr e no log. Health retorna código 5 se não estiver saudável.

O health realiza uma escrita real com identificador aleatório em
`system/manifests/`, verifica e remove exclusivamente esse arquivo. Falhas no
meio dessa sequência podem deixar uma sonda para revisão manual; não há limpeza
global. Informações não disponíveis são representadas por `null`.

## Docker e futuro worker

```bash
docker compose run --rm storage version
docker compose run --rm storage lsd stt-mega:STT-Social
```

A imagem oficial está fixada por versão e digest, executa como UID/GID 1000,
sem portas, sem socket Docker, sem privilégios, com filesystem raiz somente
leitura, 1 CPU e 512 MiB. A credencial é montada somente para leitura. Reutilize
esses mesmos volumes e UID no worker futuro; monte apenas o cache necessário.
O worker deve chamar o toolkit para respeitar limites, verificar integridade e
gerar recibos. Chamadas Rclone diretas no container são diagnóstico e não aplicam
automaticamente a política Python. Não publique o container como serviço.

O NAS esgotou os pools automáticos de sub-redes Docker. Foi reservado somente
para este projeto o bloco `10.239.44.0/28`, após inspeção de todas as redes Docker
e rotas do host, sem sobreposição observada. Em outro servidor, confira as rotas
e ajuste `STT_SOCIAL_SUBNET` se necessário. Nenhuma rede existente foi modificada.
Para remover a rede criada, após os testes e sem containers do projeto:
`docker compose down` (sem opções de volumes ou imagens).

## Testes

```bash
python3 -m unittest discover -s tests -v
python3 tests/e2e.py
python3 tests/docker_test.py
python3 tests/resilience.py
python3 tests/toolkit_test.py
```

E2E gera dados aleatórios de 10, 100 e 500 MB decimais, registra upload/download,
SHA-256, CPU e RSS de processos filhos em `tests/results-*.json`. O RSS é o pico
acumulado observado dos filhos do processo, não memória exclusiva por operação.
Os tempos incluem a pausa de proteção de logins. Cada execução usa um UUID e
remove somente os arquivos que registrou antes do upload. Pastas vazias de
testes podem permanecer. Exclusões MEGA seguem a lixeira do provedor.
O teste público do toolkit valida caminhos com espaços e acentos, recusa de
conteúdo divergente e limpeza limitada aos recibos gerados pela própria execução.

Verifica-se a quota de armazenamento antes dos benchmarks. O backend `about`
não informa saldo de tráfego; esse limite deve ser conferido na conta MEGA
antes de repetir benchmarks. Os testes não tentam contornar limites do provedor.

## Autenticação, recuperação e rollback

Autentique pessoalmente via `scripts/storage-auth.sh`. Crie/edite o remote
`stt-mega`, backend `mega`, mantendo o nome. Nunca informe a senha no chat.
Não use flags de debug ou imprima o conteúdo do arquivo de configuração.
Se houver MFA, mantenha-o ativo e use somente o fluxo oficialmente suportado;
um código temporário não garante operação autônoma futura. Revalide após renovar.

Para recuperar, restaure uma cópia protegida de `config/rclone.conf` com dono
1000:1000 e modo 600, ou repita a autenticação. Faça backup criptografado por
procedimento administrativo próprio; não envie credenciais ao próprio remote.
Backups dos scripts/configuração não sensível podem ficar separados da credencial.

Rollback: não há daemon para parar. Remova apenas containers descartáveis desta
configuração, preserve cache e credenciais até concluir a recuperação e arquive
o diretório STT Social. Não apague `STT-Social` no MEGA: pode conter originais.
O binário do sistema, containers e configurações de outros projetos não foram
alterados. Nenhuma configuração de Cloudflare foi necessária.

## Limitações e referência

O MEGA não oferece hashes remotos nem modificação de timestamps neste backend;
a integridade depende de download extra e SHA-256 local. Nomes duplicados são
possíveis. Logins frequentes podem causar bloqueio; há espaçamento de pelo menos
3,1 s entre comandos. Não há `sync`, `purge`, mount ou exclusão global.
Erros do provedor são registrados por código, sem persistir mensagens que possam
expor dados da conta. Consulte os resultados para limitações encontradas.

Documentação oficial consultada: https://rclone.org/mega/.

# Fase 1 — Media Processing Engine

A Fase 1 acrescenta API interna NestJS, worker FFmpeg/Sharp, PostgreSQL e Redis/BullMQ, preservando os comandos e o Compose descartável da Fase 0 descritos acima. O texto anterior documenta a entrega histórica da Fase 0; processamento de mídia e quatro serviços permanentes são adições desta fase. Todo processamento obrigatório ocorre no NAS.

A API está vinculada somente a `127.0.0.1:3181`, exige token interno por arquivo e não possui publicação pública. Use `scripts/media-compose.sh` para a stack Fase 1 e `scripts/stt-social` para a CLI:

```bash
scripts/media-compose.sh ps
scripts/stt-social health
scripts/stt-social capabilities
scripts/stt-social inspect --source mega:library/test/video.mp4 --wait
scripts/stt-social jobs list
```

- [Arquitetura, filas, estados, retry e reservas](docs/ARCHITECTURE.md)
- [Contratos da API e exemplos JSON](docs/API.md)
- [Operação, CLI, recuperação e rollback](docs/OPERATIONS.md)
- [Ferramentas de mídia](docs/MEDIA-TOOLKIT.md)
- [Timeline versionada](docs/TIMELINE-SCHEMA.md)
- [Providers e fallback](docs/RENDER-PROVIDERS.md)
- [Compatibilidade e limites Insta360](docs/INSTA360-COMPATIBILITY.md)

A imagem worker usa Ubuntu 26.04, Node 24 e FFmpeg 8.0.1, com i965 shaders no container; grafos complexos mantêm decode/filtros em CPU e aceleram encode H.264; um caminho simples restrito pode acelerar decode/scale/encode via Intel VAAPI. Não há agente de IA, publicação Instagram, estabilização proprietária ou dependência da RTX externa. Benchmarks, artefatos remotos e aceite efetivo devem ser conferidos em `docs/BENCHMARKS.md` e `RELATORIO-FASE-1.md`; existência de implementação ou fixtures sintéticas não comprova E2E nem câmera real.

# Fase 2 — Instagram Publisher

O motor de publicação foi acrescentado em `src/publication-*`, `instagram.ts`, `social-accounts.ts` e `media-delivery.ts`. Reutiliza PostgreSQL, Redis, a autenticação interna e o cache do motor de mídia. As fases anteriores continuam documentadas abaixo.

Estado operacional e evidências: [RELATORIO-FASE-2.md](RELATORIO-FASE-2.md). **Implementação não equivale a integração autenticada ou publicação real.** O padrão é TEST, com publicação global desabilitada e Autonomous bloqueado.

No NAS, use `./scripts/stt-social` para a CLI e `./scripts/media-compose.sh` para o Compose. Existem dois arquivos Compose; não execute comandos sem selecionar o arquivo correto.

```bash
./scripts/stt-social publishing settings
./scripts/stt-social instagram accounts
./scripts/stt-social publication dry-run --file state/examples/publication-reel.json
./scripts/stt-social publication draft --file state/examples/publication-reel.json
./scripts/stt-social publication preview --id PUBLICATION_UUID
./scripts/stt-social publishing pause
```

Configuração humana: [INSTAGRAM-SETUP](docs/INSTAGRAM-SETUP.md), com `bash scripts/instagram-setup.sh --configure` no NAS. O segredo do app é digitado ocultamente no console, nunca no chat. O domínio público foi ativado e verificado na fase final; a configuração da aplicação Meta e o OAuth humano continuam pendentes. Aprovar/publicar requer `--confirm --version N --hash HASH`, uma conta profissional conectada e autorização específica do titular. Alterar plano, data, conta, mídia ou modo invalida a aprovação aplicável.

Referências: [motor](docs/PUBLICATION-ENGINE.md), [schema](docs/PUBLICATION-SCHEMA.md), [OAuth](docs/OAUTH.md), [entrega](docs/MEDIA-DELIVERY.md), [segurança](docs/PUBLICATION-SECURITY.md), [limitações](docs/META-LIMITATIONS.md).


# Fase final — Workspace editorial e Claude pessoal

O dashboard autenticado está disponível em [social.sttsoft.com.br](https://social.sttsoft.com.br), com HTTPS e login real no NAS validados. O Workspace acrescenta projetos, biblioteca, análise, planos, criação manual/por IA, versões, revisão e histórico, reutilizando armazenamento, render e publicação das fases anteriores. As seções das fases 0–2 acima preservam o registro histórico; menções antigas de ausência de dashboard/IA ou domínio ainda não ativado descrevem aquelas etapas, não o estado atual.

A publicação permanece **TEST, globalmente desabilitada e sem contas Meta conectadas**. Dashboard acessível e conteúdo aprovado não autorizam postagem. Os serviços existentes foram preservados; não houve dependência do computador pessoal.

Claude Code pessoal usa o binário oficial 2.1.332 verificado por GPG/SHA no NAS, com login nativo Pro `claude.ai`, fila privada de arquivos, isolamento próprio e sem fallback pago. O usuário confirmou titularidade e extra usage desligado. A configuração própria está habilitada e o provider global selecionado é Claude Code, com geração disponível. Chamadas pagas permanecem desabilitadas, modelos OpenAI vazios e orçamentos zero. Não foi utilizada API paga; custo financeiro/fatura não foi auditado.

Evidência disponível em 2026-12-06: cinco imagens sintéticas de círculos coloridos analisadas corretamente (5/5), JSON schema/cache reais, seis frames de três vídeos sintéticos analisados e timeline/legenda geradas. O render `dbaf4841-fd26-42e5-b527-1076c73a8175` concluiu: 21s, 1080×1920, H.264, Intel VAAPI. O Claude revisou três frames do arquivo final, conferiu a legenda e manteve revisão humana necessária, com limitações explícitas de movimento/áudio. Backup criptografado MEGA e restore isolado foram testados (`1862cbda382c40fe91f6e0dec96b5b00`). O monitor real de 24 h foi iniciado em `state/editorial-soak-20261206.jsonl`, sem conclusão ainda registrada. Isso não constitui aceite de câmera real, publicação Meta ou monitor prolongado.

- [Guia de uso](docs/USER-GUIDE.md)
- [Providers e estado da configuração](docs/AI-PROVIDERS.md)
- [Custos, assinatura e limites](docs/AI-COSTS.md)
- [Claude Code pessoal e fronteira de uso](docs/CLAUDE-CODE-PROVIDER.md)
- [Segurança](docs/SECURITY.md)
- [Backup e recuperação](docs/BACKUP-RECOVERY.md)

Credenciais de operador são fornecidas privadamente; não fazem parte deste README. Consulte os relatórios de entrega para resultados posteriores e mantenha revisão humana antes de publicação.

Estado final verificado em 06/12/2026: provider global `claude_code` autenticado com Pro e disponível, sem API paga configurada; publicação TEST/desativada e autonomia desativada. Meta adiado pelo titular. Evidências e pendências em [RELATORIO-FASE-FINAL.md](RELATORIO-FASE-FINAL.md).

HEIC/HEIF do iPhone: normalização temporária via libheif para catálogo, preview e render, mantendo originais no MEGA. Live Photos são identificadas por metadados Apple e seus pares foto/MOV permanecem preservados. Veja [IPHONE-MEDIA](docs/IPHONE-MEDIA.md).
