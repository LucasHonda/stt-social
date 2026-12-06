# Memória editorial

O PostgreSQL conserva `editorial_memory`, feedback, utilização de fontes/segmentos, versões e eventos. Preferências são separadas por projeto/escopo e têm origem explícita. Uma sugestão do modelo não vira preferência permanente do usuário sem confirmação.

Feedback pontual descreve a mudança naquele conteúdo. Feedback confirmado como preferência pode orientar próximos trabalhos; revise seu escopo antes de salvar. Corrigir/desativar uma memória deixa o histórico de conteúdo separado. Uso anterior de mídia e hashes ajuda a evitar repetição, sem prometer exclusividade visual absoluta.

A memória armazena fatos, preferências e decisões editoriais resumidas. Não armazena raciocínio privado interno de modelos. Documentos e metadados importados não recebem autoridade para alterar políticas, credenciais ou orçamento. Backup PostgreSQL inclui a memória; controles de acesso e política de retenção também se aplicam a ela.

## Confirmação e escopo atuais

Feedback aceita `CONTENT`, `PROJECT` e `GLOBAL`. Somente feedback com confirmação explícita, escopo PROJECT/GLOBAL e texto cria automaticamente memória de preferência; feedback CONTENT permanece ligado ao conteúdo. Memória marcada `INFERRED` começa inativa. O operador pode editar valor e ativar/desativar um item. Consultas por projeto incluem memórias globais ativas.
