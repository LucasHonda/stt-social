# STT Social — fase final

Autoridade: `docs/PHASE-FINAL-SPEC.md`. Não reescrever motores anteriores. Runtime exclusivamente NAS/MEGA/APIs autorizadas. Usuário autorizou reinício controlado do Tunnel em 05/12/2026; escolheu desenvolver **sem chamadas pagas**, fornecedor/orçamento de IA pendentes. Nenhuma autorização de publicação real ou autônoma.

Atualização do usuário: priorizar avaliação do Claude Code oficial com sua assinatura Claude Pro, uso pessoal no NAS, sem extração de tokens e sem habilitar API ou uso extra. Verificar termos atuais antes de integrar; autenticação humana somente pela ferramenta oficial. Se permitido, comprovar headless/JSON/imagens/frames/timeline/render/legenda, fila persistente, isolamento e suspensão por quota. Providers existentes permanecem opcionais, nunca fallback pago automático. Autenticação pendente não paralisa componentes independentes. Evidências em `docs/CLAUDE-CODE-PROVIDER.md`.

## Arquitetura e decisões

Manter módulos `src/` e bancos existentes. Adicionar Next.js em `apps/web`, um editorial-worker conservador, catálogo PostgreSQL, provider multimodal externo, orçamento transacional, registry fechado de ferramentas, harness persistido, memória/feedback/projetos e Policy Engine determinístico. Sessões de operador seguras no BFF; Bearer interno nunca chega ao navegador. Gateway público atual delega somente dashboard/BFF e mantém callback/entrega/legal separados; API administrativa continua privada. Interface escura, acervo como protagonista, navegação compacta e laranja discreto como destaque; sem métricas fictícias.

## Etapas

- [x] Ler especificação e conferir serviços/pendências atuais.
- [x] Congelar contratos/schema do catálogo, IA, agente e web.
- [x] Provider IA, catálogo, inteligência, watcher e limites de custo (agente catálogo/IA).
- [x] Dashboard Next.js, autenticação/BFF, biblioteca, studio, workspace, calendário, agent/activity/settings (agente web).
- [x] Perfil, memória, projetos, feedback, ferramentas, harness, curadoria/revisão e Policy Engine (principal).
- [x] API/worker/integrar motores e previews privados (principal).
- [ ] Backup/restore, documentação, preflight Tunnel e teste prolongado (agente operações).
- [x] Implantar serviços isolados, preservar 100+ serviços, ativar rota autorizada com rollback.
- [x] Testar contratos, segurança, orçamento, prompt injection, fluxos com fixtures e infraestrutura real.
- [ ] Revisão independente, correções, browser QA desktop/iPad/mobile e evidências.
- [ ] Configuração humana IA/Meta e aprovações reais quando indispensáveis, mantendo independentes em andamento.

## Segurança e comprovação

Padrões: IA paga desligada/orçamentos zero, publicação TEST/kill false, Travel desabilitado. Modelo não pode ler credenciais, executar shell, alterar orçamento/políticas, aprovar ou liberar publicação. Entrada multimodal é dado não confiável. Aprovação/política vinculada à versão, fontes e revisão. Direitos de músicas explícitos; sem música não autorizada. Localizações desconhecidas permanecem desconhecidas. APIs sem chave geram configuração pendente, não análise fictícia.

Testes externos simulados serão explicitamente diferenciados. Fixtures existentes são sintéticas; gravações Insta360 e operação contínua de 24h não serão declaradas realizadas sem prova. Banco/filas/cache globais reutilizados. Histórico preservado, originais nunca excluídos. Finalização de posts ambíguos nunca reenvia o POST.

## Evidência atualizada em 06/12/2026

Claude oficial autenticado com Pro; cinco imagens5/5, seis frames, timeline/legenda e Reel Intel VAAPI concluído no NAS. Revisão do Reel final em andamento. Suite NAS108/107pass/1skip, HTTP24checks, PG/Redis publicação20 e OAuth13 com Meta simulada, backend7dias virtuais90checks. Monitor real24h iniciado, ainda sem duração completa; Meta/OAuth/postagem real e iPad/GO3S físicos continuam pendentes. Backup e restauração isolada iniciais passaram; novo snapshot com schema final em andamento. Não houve autorização de APIs pagas ou publicação autônoma.
