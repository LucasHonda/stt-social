# STT Social — fase final: implantação e validação

Registro em 06/12/2026. A implementação está implantada; o aceite integral permanece aberto para OAuth/publicação Meta, teste contínuo de 24 horas e gravação real Insta360. Nenhuma publicação real ou autonomia foi ativada.

## 1. Resumo executivo

O estúdio privado está acessível em https://social.sttsoft.com.br com autenticação. Catálogo, projetos, agente, memória, revisão, calendário, políticas e integração com os motores existentes estão implementados. Claude Code oficial autenticado com a assinatura pessoal Pro executou análise multimodal real no NAS. APIs pagas permanecem desligadas.

## 2. Arquitetura final

Next.js/BFF autenticado → API NestJS privada → PostgreSQL e BullMQ/Redis → editorial-worker → Media Processing Engine e Publication Engine. O runner nativo Claude utiliza fila privada de arquivos, volume próprio de autenticação e rede dedicada. Não recebe banco, socket Docker, credenciais MEGA/Instagram nem permissão de publicação. Toda edição/renderização permanece no Media Processing Engine.

## 3. Funcionalidades implementadas

Importação estável, upload com outbox persistente, catálogo técnico/multimodal, thumbnails privados, busca/favoritos, projetos, perfil/memória/feedback, planejamento com schemas, seleção de segmentos, timeline editável/versionada, render, revisão e preparação de publicação. Limites de iterações/render, cancelamento concorrente, retomada e fingerprints protegem as fontes. Watcher e Travel Mode existem, mas começam desabilitados.

## 4. Telas disponíveis

Visão geral, biblioteca, Content Studio, Workspace, agente conversacional, calendário, atividade, projetos e configurações. Login e dados reais do NAS foram conferidos no navegador; layouts de tablet e celular são emulação de viewport, sem alegar teste físico no iPad. A QA móvel encontrou filtros excessivamente estreitos, corrigidos para duas colunas legíveis e estados reais do catálogo.

## 5. Providers de IA

ClaudeCodeProvider implementado para o único titular, usando o CLI oficial sem extração de OAuth. OpenAI Responses permanece opcional, sem chave/autorizações de gasto. Anthropic API, Gemini, Ollama e Heuristic permanecem pontos de extensão identificados como não implementados; não são integrações fictícias. O caminho manual determinístico funciona sem provider. Não existe fallback pago automático.

## 6. Modelos utilizados

CLI Claude Code 2.1.332, alias oficial `sonnet`; a saída nativa informou `claude-sonnet-5-5`. O modelo resolvido não é deduzido de uma tabela. Registro OpenAI no código não equivale a seleção nem execução.

## 7. Custos observados

Nenhuma chave de API paga configurada ou chamada paga autorizada. Autenticação `claude.ai`, plano `pro`, e confirmação humana de extra usage desligado. Custos de fatura são desconhecidos (`null`); valores em dólares do CLI são equivalentes de API, nunca cobranças observadas. Nenhum saldo/horário de renovação é inventado. Não foi contratada assinatura adicional.

## 8. Ferramentas do agente

Registry fechado para catálogo, inspeção, frames, segmentos, timeline, render, calendário, memória e preparação de rascunhos. Schemas e contexto de projeto/run são obrigatórios. Shell, credenciais, alteração de orçamento e aprovação/liberação de publicação não estão disponíveis ao modelo. A decisão final de envio verifica a política no backend.

## 9. Funcionamento da memória

Preferências, projeto, conteúdo, versões e feedback são persistidos no PostgreSQL. Feedback global exige confirmação e não é promovido silenciosamente. Métricas Instagram indisponíveis continuam desconhecidas. A simulação de sete dias exercitou memória/feedback e 14 versões reais em schema isolado.

## 10. Resultados de curadoria

Cinco imagens sintéticas locais tiveram cores/formas corretas em 5/5 casos. Uma repetição foi atendida por cache, sem nova geração. Seis frames extraídos de três vídeos sintéticos geraram seleção válida de IDs/tempos, narrativa, legenda e timeline. Isso comprova o caminho multimodal real; não comprova curadoria estética de uma viagem real.

## 11. Reels produzidos

POC Claude: job `dbaf4841-fd26-42e5-b527-1076c73a8175`, destino `rendered/reels/claude-pro-poc/`. A primeira tentativa encontrou SAR desigual após escala; corrigido com normalização após o último scale/overlay. O teste FFmpeg real passou para cover/contain/background_blur; o mesmo job foi retomado sem repetir a IA. Resultado concluído: 21s, 1080×1920, H.264, Intel VAAPI. A revisão real de três frames pelo Claude confirmou legenda/conteúdo sintético e apontou limitações; revisão humana continua obrigatória. Evidência em `tests/final-claude-poc.json`.

## 12. Photo Dumps produzidos

O carrossel de cinco fotos da Fase 1 permanece preservado. A aceitação final usa projeto sintético próprio e o pipeline real MEGA/motor; resultado adicional em `tests/final-editorial-live.json`. O relatório não trata fixtures de transporte como carrosséis renderizados.

## 13. Resultados de publicação

Publication Engine preservado, modo TEST e kill switch global desligado. Zero contas Meta conectadas, zero posts reais. Domínio/callback/legal estão publicados; configuração do app e OAuth humano foram adiados expressamente pelo usuário. Reel e carrossel reais exigem previews e autorizações específicas separadas. Autonomia continua desabilitada.

## 14. Testes realizados

No NAS: 114 testes TypeScript compilados, 113 aprovados, um opcional ignorado, zero falhas. Incluem FFmpeg real, contratos, corrida de versões/cancelamento, hashes das fontes, outbox, políticas e isolamento lógico. Segurança HTTP pública: 24 verificações aprovadas, com login real, cookies Secure/HttpOnly/Strict, CSRF/Origin, rotas privadas, no-store e bloqueio de upstream arbitrário.

## 15. Testes simulados

Sete dias virtuais executaram módulos reais com PostgreSQL em schema isolado: 90 verificações, 14 versões, limites diário/semanal/orçamento/privacidade, cancelamento, perda de ACK e fonte substituída. Relógio e transportes IA/render são explicitamente simulados; zero chamadas externas ou publicações. Quota Claude, timeout, indisponibilidade e respostas inválidas foram injetados nos testes; não esgotamos a assinatura real.

## 16. Testes reais

Instalação com assinatura GPG/SHA oficial, autenticação Pro, `claude -p`, JSON, imagens locais, frames de vídeos e cache; rede dedicada recusando host/banco e permitindo HTTPS público. Um canário inofensivo fora do diretório autorizado foi solicitado pelo Read real e recusado, sem exposição do conteúdo. Backup AES-GCM no MEGA e restauração em banco temporário passaram. Fluxo técnico de importação utiliza arquivos reais verificados por SHA-256 no MEGA; síntese descreve o conteúdo das mídias, não um transporte simulado.

## 17. Consumo de recursos

Limites mantidos por container: editorial-worker 0,75 CPU/768 MiB; web 0,75 CPU/512 MiB; Claude 0,75 CPU/1 GiB; render 2 CPU/2 GiB com Intel VAAPI. Métricas observadas e amostras em `tests/final-runtime.json` e `state/editorial-soak-20261206.jsonl`; não confundir limites configurados com consumo medido. Verificação remota por hash e contenção do Toolkit tornam ingestão de várias mídias lenta; o progresso é persistente.

## 18. Containers adicionados

Três nesta fase: web, editorial-worker e claude-code. Total observado: 109 containers, incluindo os seis próprios das fases anteriores. API, gateway, publicação e render próprios foram atualizados de forma controlada; PostgreSQL/Redis existentes foram mantidos.

## 19. Estado dos serviços anteriores

Os 100 serviços de outros projetos mantiveram ID, início e execução, comparados ao baseline. O reinício autorizado do Cloudflare Tunnel usou backup, validação de 29 domínios e rollback preparado; nenhuma regressão detectada. A rede/firewall Claude usa cadeia e subnet exclusivas, sem reiniciar serviços alheios.

## 20. Estado do cache

Cache global de 40 GiB e piso de 50 GiB livres mantidos. Reservas, bytes atuais, retenções e espaço livre constam em `tests/final-runtime.json`. Não declarar cache zerado enquanto houver ingestão/render/previews ativos. Previews têm leases/TTL, não cópia permanente de vídeos. Cleanup só é concluído quando `released:true`.

## 21. Limitações

Nenhuma gravação real GO 3S fornecida; inspeção por frames não avalia todo movimento/áudio. Capacidade da assinatura Pro é compartilhada e limitada; quota/renovação não foram disponibilizadas pelo CLI. Uso pessoal do binário nativo não concede autorização para transformar a assinatura em API/proxy para terceiros. Ver conclusão e fontes em `docs/CLAUDE-CODE-PROVIDER.md`.

## 22. Pendências

OAuth Meta e publicações reais autorizadas (adiados pelo usuário); completar 24 horas de observação; teste com mídia real Insta360 e iPad físico. A pendência externa não impediu implementação e testes independentes. Não há aceite integral anunciado.

## 23. Riscos para a viagem

Cota Pro indisponível implica aguardar/retomar, sem cobrança automática. MEGA e acesso externo precisam de conectividade. Mudanças de permissões Meta podem impedir postagem. Retenção segura de resultados ambíguos evita duplicar posts, mas requer revisão humana. Evitar localização em tempo real e conteúdo sensível até revisão específica.

## 24. Checklist de preparação

- Confirmar assinatura, extra usage desligado, capacidade de processamento e recuperação de autenticação.
- Concluir OAuth profissional e conferir perfil/permissões sem publicar automaticamente.
- Revisar separadamente um Reel e um carrossel reais antes de autorizar qualquer POST.
- Terminar o monitor real de 24 horas e conferir erros/recursos/cache.
- Validar mídia GO 3S e experiência no iPad físico.
- Guardar a chave externa de recuperação em local privado; não colocá-la no MEGA junto ao backup.
- Só ativar Travel/Autonomous mediante autorização explícita, escopo, período e limites.

## 25. Evidências de funcionamento

`docs/CLAUDE-CODE-PROVIDER.md`, `tests/final-linux-unit-fixed.log`, `tests/final-dashboard-security.json`, `tests/final-editorial-ai-integration.json`, `tests/final-multiday-integration.json`, `tests/final-claude-isolation.json`, `tests/final-claude-permission-probe.json`, `tests/final-runtime.json`, `tests/final-editorial-live.json`, `tests/final-claude-poc.json`, `tests/final-baseline-restore.json` e `state/editorial-soak-20261206.jsonl`. Arquivos de testes em andamento só comprovam o que seu conteúdo registrar, não sucesso antecipado.

## Atualização final das evidências — 06/12/2026

- Provider global Claude Code disponível, autenticação Pro persistida após reinício, fila sem pausa e zero pendências. APIs pagas desligadas.
- Fluxo real completo HTTP/worker/Claude: conversa `a42aa0a2-cdc3-4561-9880-c8f44696a712`, Reel `de9c787a-0160-4a94-9842-06f0b99be401`, render `223b1a24-51d3-497a-9cc2-4f64ffe0f1f0` concluído em 21s, Intel VAAPI. Planejamento e revisão de cinco frames pelo Claude; aprovação humana ausente e nenhuma publicação. Evidência: `tests/final-native-harness.json`.
- Catálogo real: mídia sintética `e76c0f49-814e-4f22-a3d7-b43c83ac8390` READY, análise COMPLETE com forma/cor/texto corretos e localização desconhecida (`tests/final-native-catalog.json`).
- Preview HTTPS privado respondeu Range 206; o vídeo real tocou no navegador até 6,55s, 1080×1920, sem erro. Não se afirma cache frio nem avaliação completa de áudio/movimento (`tests/final-dashboard-preview.json`, `tests/final-browser-qa.json`).
- Upload HTTPS de 35.123 bytes confirmado no MEGA por SHA-256; oversized recebeu 413 (`tests/final-upload-http.json`). Gateway público de derivados passou oito verificações reais de Range, expiração e revogação, sem Meta (`tests/final-public-origin.json`).
- Editor de timeline corrigido e implantado: ordem/cortes/remoção/adição definem o payload salvo; segmentos distintos do mesmo vídeo são preservados. Oito testes de frontend passaram. QA no navegador confirmou reordenação, remoção (21→14s) e adição de trecho de cinco segundos (14→19s), sem salvar/alterar o Reel já revisado.
- Custos desconhecidos permanecem null/travessão; nove cenários com PostgreSQL verificam as projeções. Fatura não foi auditada.
- Backup completo `fdba4a9138734bdb808b0c3bc9d632f1` verificado e restaurado em banco temporário; limpeza confirmada (`tests/final-complete-backup.json`, `tests/final-complete-restore.json`).
- Última coleta: 109 containers, 100 serviços anteriores preservados, cache medido zero. Monitor 24h: 94 amostras, 5.862,4 segundos observados (~98min), ainda incompleto e com uma falha de observação registrada. Não constitui aprovação de estabilidade por 24h.
