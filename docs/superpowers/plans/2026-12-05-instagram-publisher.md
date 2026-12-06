# Fase 2 — Instagram Publisher

Autoridade: `docs/PHASE-2-SPEC.md` (pedido integral do usuário). Execução autônoma autorizada até configuração humana da Meta e aprovações específicas de publicação. Nenhuma publicação real autorizada ainda.

## Decisões

Reutilizar src/ TypeScript, PostgreSQL, Redis, BullMQ, bearer interno e Toolkit. Instagram Login prioritário; somente APIs oficiais, sem dependência de página Facebook. InstagramProvider separado de domínio. Test Mode e kill switch persistente desligado como padrão. Autonomous rejeitado. Publicação ambígua nunca reenviada automaticamente. Aprovação vinculada ao hash e versão, invalidada por alteração. Entrega somente de saídas verificadas do motor, mesmas reservas globais. OAuth e gateway públicos em processo separado com whitelist de rotas; API interna continua loopback. Sub-rede existente preservada. Segredos externos ao banco, somente NAS.

## Tarefas e responsáveis

- [x] Inspecionar NAS, contratos, documentos, serviços e documentação Meta atual.
- [x] Provider Instagram, OAuth, criptografia, contas e renovação (agente provider).
- [x] Artefatos verificados, cache compartilhado e gateway temporário (agente delivery).
- [x] Contratos, persistência, versões, aprovações, toolkit, fila e recuperação (principal).
- [x] API, CLI, OpenAPI, preview e health (principal).
- [x] Guia Meta, limitações e documentação de operação (agente documentação).
- [x] Implantação isolada, testes reais de infraestrutura + mocks explícitos de Meta e revisão independente.
- [ ] Configuração humana Meta/OAuth quando necessária; só então testes de conta.
- [ ] Preview e autorização específica Reel, depois autorização separada carrossel.
- [ ] Manifestos, limpeza, restauração Test Mode/kill switch e relatório verdadeiro.

## Verificação

Testes de schema, criptografia, CSRF, mídia, aprovações, UTC/IANA/DST, idempotência, kill switch, gateway HEAD/Range/expiração/traversal, autenticação, PostgreSQL/Redis/BullMQ e recuperação. Falhas externas simuladas declaradas; sem interrupção da rede NAS. Monitorar IDs e início dos 104 containers existentes. Regressões Fase 0/1. Não declarar publicação real sem IDs e confirmação API.

## Registro

Inspeção NAS inicial: 104 containers, quatro serviços STT Social ativos. Reuso confirmado. Documentação Meta apresenta exemplos v27.0, mas tabela de versões confirma v26.0 liberada em 29/07/2026 e v25.0 até 29/07/2028; selecionar v26.0 até nova evidência. Há limites inconsistentes 50/100 no mesmo guia; consultar quota da conta e usar o menor limite documentado como fallback conservador explicitamente identificado.

## Fechamento operacional parcial

42 TS,11 storage,20 integração PG/Redis/BullMQ,13 OAuth simulado/PGreal,14 API/segurança,8 gateway reais: todos aprovados. Dois demos TEST_COMPLETED com MEGA real; Reel retomado após restart próprio. Revisão final corrigiu associação de artefatos por versão e refresh concorrente com desconexão; re-review sem achados pendentes. Cache0/reservas{};106containers;103anterioresexcetoAPIatualizada preservados. TEST/killfalse/contas0/postsreais0. Bloqueios: ativação da rota compartilhada (candidato validado, CanReload=no); configuração humana Meta/OAuth; autorizações separadas para os posts. Não declarar Fase2integral. Relatório e provas no repositório e NAS.
