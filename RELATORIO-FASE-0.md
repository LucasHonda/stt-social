# STT Social — relatório técnico da Fase 0

Validação final: 05/12/2026, 13:00 (America/Sao_Paulo). NAS confirmado:
`server-i5`, Ubuntu 26.04 LTS, usuário operacional UID/GID 1000.

**Resultado: integração NAS–MEGA funcional e validada.** Não houve desenvolvimento
editorial, de dashboard, Instagram ou editor de vídeos. Nenhum serviço permanente
foi implantado e nenhuma dependência operacional do computador pessoal foi criada.

## Alterações e arquivos

Tudo instalado em `/data/apps/stt-social`, seguindo o padrão `/data/apps` existente:

- `bin/rclone`: Rclone oficial 1.76.0, SHA-256 do ZIP conferido. Binário antigo do
  sistema preservado. Os arquivos temporários da instalação foram removidos.
- `config/rclone.conf`: remote `stt-mega`, autenticação feita pessoalmente pelo
  usuário; arquivo 600, diretório 700. Não foi copiado para o computador pessoal.
- `config/storage.json`: cache máximo 40 GiB, reserva livre mínima 50 GiB,
  transferências 2, processamento futuro 1 e timeout configurável.
- `scripts/storage-{health,list,download,upload,verify,cache-cleanup,benchmark}.sh`,
  `scripts/storage.py` e `scripts/storage-auth.sh`.
- `config/receipts.json`, `logs/storage.jsonl`, `cache/{downloads,processing,rendered,uploads}`.
- `compose.yaml`, `README.md`, `.gitignore`, testes e evidências JSON em `tests/`.
- Estrutura completa `stt-mega:STT-Social/` com inbox, library, assets, rendered,
  published, quarantine e system e todas as subpastas pedidas.

Configurações e credenciais de outros projetos não foram modificadas. Não houve
restart do NAS, interrupção de containers nem limpeza global de Docker.

## Teste 1 — Conectividade: aprovado

Remote autenticado; listagem real e consulta `about` funcionais. Todas as 14
pastas finais solicitadas foram conferidas por listagem recursiva. Health final
retornou `connected`, `readable` e `writable` verdadeiros e `status=healthy`.
A escrita é comprovada por uma sonda aleatória, releitura e exclusão apenas da sonda.

## Teste 2 — Upload: aprovado

Upload de arquivos aleatórios de 10, 100 e 500 MB, existência e tamanhos remotos
confirmados. Teste adicional dos scripts públicos com `Itália #1.bin` aprovado.

## Teste 3 — Download e integridade: aprovado

Downloads reais dos três tamanhos com SHA-256 idêntico ao original. Os scripts
públicos de download e verify também passaram. Destino existente com conteúdo
igual foi aceito sem sobrescrita; conteúdo divergente foi recusado com código 6.
O backend não fornece hash remoto; a validação usa releitura e comparação local.

## Teste 4 — Benchmark: aprovado

MB decimais. Taxas efetivas incluem inicialização, login e pausa de proteção
entre comandos. CPU é tempo de CPU dos filhos / tempo decorrido, em relação a
um núcleo; RSS é o maior pico acumulado de processos filhos observado até ali,
não memória exclusiva da operação nem memória total do servidor.

| Arquivo | Upload MB/s | Download MB/s | Upload s | Download s | CPU upload/download % | Pico RSS MiB |
|---|---:|---:|---:|---:|---:|---:|
| 10 MB | 0.675 | 0.732 | 14.813 | 13.660 | 3.60 / 5.25 | 120.91 |
| 100 MB | 2.019 | 2.416 | 49.534 | 41.398 | 2.83 / 8.65 | 147.34 |
| 500 MB | 2.643 | 9.370 | 189.192 | 53.364 | 2.85 / 24.97 | 149.14 |

Nenhum erro de transferência, bloqueio ou throttling explícito do provedor foi
observado. Antes do benchmark o MEGA informou 475.275.814.371 bytes de espaço livre,
suficientes para os 610 MB gerados. A API `about` informa quota de armazenamento;
o saldo de tráfego não foi disponibilizado por esse backend e permanece uma
limitação para planejamento de benchmarks repetidos.

## Teste 5 — Docker: aprovado após correção

Imagem oficial fixada em `rclone/rclone:1.76.0` e digest
`sha256:7cbeec24a44f206067597c0368be4de90ae19a64d5113c7d1938bd737a81e466`.
Upload/download reais de 1 MB e SHA-256 idêntico. Container descartável UID/GID
1000, configuração somente leitura, raiz somente leitura, sem capabilities,
sem privileged, sem socket Docker, sem portas, 1 CPU e 512 MiB.

Falha inicial: o Docker esgotou seus pools automáticos de sub-redes. Após inspecionar
redes Docker e rotas do host, foi configurada a rede exclusiva `10.239.44.0/28`,
sem sobreposição observada. Nenhuma rede existente foi alterada. A reexecução passou.
Não há container STT Social permanente; a rede e a imagem ficam disponíveis para
futuras execuções e o README documenta sua remoção restrita ao projeto.

## Teste 6 — Resiliência: aprovado

- Conexão recusada por endpoint HTTP local isolado: falha detectada, sem alterar
  rede real do NAS. Timeout/retry/backoff também cobertos por teste automatizado.
- Conta deliberadamente inválida em configuração temporária isolada: recusada;
  nenhuma alteração na credencial real.
- Arquivo remoto inexistente: código 3.
- Reserva local simulada acima do disponível: transferência bloqueada, código 4.
- Processo Rclone de transferência local interrompido: código 143; arquivos sem
  recibo de integridade preservados pelo toolkit.
- Mesmo arquivo enviado novamente: operação idempotente. Conteúdo divergente:
  recusado sem sobrescrever.

Sete testes automatizados de segurança passaram no NAS, incluindo traversal,
symlinks, diretórios temporários, capacidade, recibos, cleanup restrito e retries.
A revisão independente identificou dois problemas de isolamento e symlinks,
corrigidos e revalidados antes da conclusão.

## Teste 7 — Limpeza: aprovado

Excluídos somente objetos com UUID e caminhos registrados desta execução.
A listagem recursiva final de `STT-Social` contém zero arquivos ativos; as pastas
permanecem. Cache local: zero bytes de arquivos. A limpeza pública foi exercitada
sobre os recibos do próprio teste, com nova verificação remota antes de cada remoção.
Nenhum arquivo pessoal preexistente foi movido, alterado ou excluído.

As exclusões MEGA seguem a lixeira. Aproximadamente 611,13 MB de dados sintéticos
permanecem contabilizados lá; a lixeira não foi esvaziada globalmente. A quota de
armazenamento final abaixo já reflete esse consumo. Diretórios vazios de testes
e recibos históricos podem permanecer, sem mídia em cache.

## Espaço, recursos e preservação dos serviços

- NAS livre no health final: 130,140,454,912 bytes (121.20 GiB).
- MEGA total: 750 GiB; livre: 474,664,686,243 bytes (442.07 GiB).
- Cache máximo: 40 GiB; reserva livre mínima: 50 GiB; cache final: 0 bytes.
- Rclone no benchmark: pico observado de 149,14 MiB de RSS; maior média de CPU
  por operação: 24,97% de um núcleo, durante o download de 500 MB.
- 100 containers existentes em execução ao final; nenhum com início/reinício
  durante a tarefa. Não foram feitos testes funcionais individuais dos 100 apps.

## Pendências e próxima fase

Nenhum teste obrigatório ficou reprovado ou pendente na validação final. O saldo
de tráfego MEGA não é observável por `about`; consulte a conta antes de testes
volumosos repetidos. Não foi exercitada restauração de backup nem renovação futura
de autenticação; os procedimentos estão documentados e a autenticação atual
foi usada com sucesso repetidamente.

O futuro worker deverá reutilizar o UID, mounts e toolkit, respeitar a política
de cache e o processamento concorrente 1. Chamadas Rclone diretas no container
são diagnóstico e não aplicam automaticamente os limites Python. Integre o JSON
do health com cadência moderada: cada chamada realiza login e teste de escrita.
Não avance para publicação social sem uma fase própria de requisitos e testes.

Arquitetura, uso de cada script, testes, recuperação e rollback estão no README.
Evidências: `tests/results-phase0-*.json`, `docker-results.json`,
`resilience-results.json`, `toolkit-results.json`, `health.json` e
`final-validation.json`. Nenhuma credencial é incluída nesses artefatos.
