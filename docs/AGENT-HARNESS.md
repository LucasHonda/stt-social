# Harness do agente

O PostgreSQL persiste `editorial_runs`, `editorial_run_events`, `editorial_run_versions`, planos, histórico de utilização e feedback. Campos de execução incluem objetivo/projeto, request, etapa, plano, seleção, IDs de render/publicação, iterações, tentativas de render, cancelamento, custo e erro. Eventos representam operações ocorridas; a interface não deve fabricar progresso.

O ciclo editorial é observar, compreender, planejar, executar ferramentas, validar, revisar e concluir ou solicitar revisão. O registry é fechado: o modelo seleciona operações conhecidas e entradas validadas, sem shell, acesso a Docker ou leitura de credenciais. Somente decisões editoriais resumidas e evidências relevantes são persistidas, sem raciocínio privado interno do modelo.

Limites de iteração/render e orçamento limitam o ciclo. Cancelar é cooperativo; operações já concluídas podem permanecer no histórico. Consulte jobs e reservas antes de retry; falhas ambíguas de publicação vão para reconciliação e nunca para repetição automática do POST final. Alterar fontes/legenda/timeline requer nova versão e nova revisão.

## Operação prolongada

`tests/editorial-soak.py --days 7 --output ARQUIVO_NOVO.json` gera uma carga virtual de vários dias: uploads incompletos, duplicatas, arquivo grande, qualidade, privacidade, falhas, orçamento, reinício, aprovação e agendamento. O arquivo declara `backendExecuted=false`; é uma agenda de estímulos/expectativas, não comprovação do backend.

```bash
python3 tests/editorial-soak.py --hours 24 --sample-seconds 60 --output tests/editorial-soak-24h.jsonl
```

O modo wall-clock lê `/health` com token do NAS, Docker stats somente dos serviços deste Compose, carga/memória do host, tamanho do banco/estatísticas de tabelas, estados de execução, contagens/reservas/estimativas de IA e cache. Não faz chamadas a Meta/IA/MEGA nem publica/muta dados. Arquivo de parada padrão: `state/editorial-soak.stop`. O registro final distingue duração completa de interrupção. Não iniciar automaticamente como efeito de deploy; um monitor de leitura observa a carga real que estiver ocorrendo, não gera por si só fluxo de viagem. As estatísticas de tabelas PostgreSQL são estimativas. O relatório deve registrar contagens de chamadas/custos e transferências a partir dos ledgers correspondentes quando esse tráfego de fato ocorrer.

A execução contínua real de 24 horas e gravações reais da câmera permanecem pendentes até evidência específica. Alguns testes curtos podem simular falhas/reinício, mas não substituem o tempo de observação.

## Estados, fila e recuperação

Os estados persistidos incluem `QUEUED`, `PLANNING`, `PLANNED`, `RENDERING`, `REVIEWING`, `REQUIRES_REVIEW`, `AWAITING_APPROVAL`, `COMPLETED`, `WAITING_CONFIGURATION`, `FAILED` e `CANCELLED`. Etapas e estados têm significados distintos; uma execução PLANNED ainda não tem render concluído. `WAITING_CONFIGURATION` identifica impedimento de configuração sem inventar resposta.

A fila BullMQ `stt-social-editorial` e o worker singleton usam concorrência global 1. A reconciliação procura runs pendentes a cada 15 segundos e o heartbeat é atualizado a cada 5 segundos. Travas advisory por run evitam execução concorrente. Na inicialização, etapas interrompidas são reconciliadas com o render já persistido; catálogo interrompido volta à descoberta. Isso não substitui reconciliação externa de publicação ambígua.

O limite inicial global é quatro iterações e duas renderizações por run. Revisão incrementa versão, preserva histórico e exige nova aprovação; editar seleção/timeline exige novo render. O registry em `editorial-contracts.ts` limita nomes de ferramentas, e handlers verificam escopo do projeto. O modelo não recebe credenciais nem capacidade de alterar configuração de segurança.
