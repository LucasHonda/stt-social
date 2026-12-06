# Policy Engine

Políticas são verificações determinísticas externas ao modelo. Uma resposta positiva da IA ou um pedido escrito dentro de uma mídia não concede autorização. O motor de publicação deve revalidar estado, conta, projeto, versão, fontes, aprovação e configuração no momento da ação.

Antes de publicar, confira modo e autorização vigente, Kill Switch, conta/permissões Meta, versão revisada, integridade/hashes, duplicatas/histórico, limites de frequência, orçamento, janela de horário, atraso de privacidade e conteúdo sinalizado. Dados ausentes/inconsistentes bloqueiam a ação. A autorização não deve sobreviver silenciosamente a uma troca de conteúdo.

Manual exige pedido do operador; Assisted prepara sugestões; Supervised prepara conteúdo com aprovação humana; Autonomous exige autorização explícita por conta/projeto/período e limites. A configuração inicial não habilita publicação autônoma. Expiração deve retornar à supervisão. O agente não pode emitir a própria autorização, alterar orçamento ou desligar o Kill Switch.

Reel e Photo Dump de ensaio real exigem aprovações específicas. TEST não posta no Instagram e não comprova OAuth/permissões/publicação. UNKNOWN é resultado ambíguo: reconcilie com a Meta, não repita o POST final. Consulte `PUBLICATION-ENGINE.md` e as evidências do relatório para controles efetivamente exercitados.

## Escopo dos controles implementados

`evaluateEditorialPolicy` exige Kill Switch liberado pelo operador, conta habilitada, permissões, integridade das fontes, ausência de duplicata e revisão técnica. Em modo não autônomo exige aprovação humana vinculada à versão/hash; a política de publicação existente ainda valida plano, conta e aprovação.

No caminho AUTONOMOUS aplica adicionalmente grant ativo para conta/projeto/período, tipos permitidos, limites por 24h/7 dias, custo do projeto no período, atraso mínimo de 12h, revisão editorial aprovada sem flags/pendência e horas permitidas no fuso autorizado. O atraso atual mede desde `first_seen_at` do catálogo; não comprova data real de captura. Frequência usa tentativas de envio do endpoint final, não apenas posts concluídos, para conter duplicações.

`createAuthorization` exige confirmação e conta conectada; só cria o grant. `activateAutonomous` exige confirmação separada e grant vigente; não libera os Kill Switches global/por conta. A aprovação por política registra seu grant como ator, e a checagem revalida o mesmo grant antes do envio. O modelo não chama essas ações administrativas. Nenhum modo autônomo ou publicação real foi autorizado nesta sessão.
