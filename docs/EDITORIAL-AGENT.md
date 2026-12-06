# Editorial Agent

O agente editorial coordena catálogo, perfil, memória, planejamento e motores existentes. Um pedido deve produzir uma execução persistida com ID, objetivo, plano, fontes selecionadas, eventos, artefatos e estado observável. Não equivale a um chatbot livre com acesso ao NAS.

O trabalho editorial propõe narrativa, ordem das fotos/trechos, ritmo, preset, legenda e revisão. Mídias e respostas de modelos são dados não confiáveis. Localização desconhecida continua desconhecida; experiências pessoais e direitos musicais não podem ser inventados. Use somente áudio com autorização/licença registradas ou áudio original/silêncio conforme permitido.

A renderização utiliza o Media Processing Engine e a preparação/publicação utiliza o Publication Engine. Planejar não comprova que um render terminou; preparar não comprova postagem real. Verifique IDs e estados dos jobs e o preview final. Sem provider configurado e despesa autorizada a execução deve informar configuração pendente, sem inventar análise.

O operador pode acompanhar atividade, cancelar e pedir revisão. Cada nova versão deve ser inspecionada e aprovada conforme a política vigente. Aprovação editorial e aprovação de publicação são decisões distintas. O agente não pode ampliar orçamento, ler chaves, executar shell, alterar permissões, desativar o Kill Switch, aprovar a própria postagem ou excluir originais.

Consulte `AGENT-HARNESS.md`, `POLICY-ENGINE.md`, `CONTENT-STUDIO.md` e o relatório final para distinguir implementação, fixtures e operação real.

## Comportamento implementado

`EditorialService` mantém projetos com ID textual (slug), execuções UUID, feedback, memória, calendário e notificações. `processEditorialRun` registra observação, consulta catálogo/memória e produz um plano validado. A criação editorial livre e respostas conversacionais gerais usam o provider autorizado. A ferramenta local pode consultar o catálogo; o comando explícito de pausar publicações é tratado sem chamada de IA.

No Studio, a opção manual envia `manual:true`: ordem e mídias escolhidas pelo operador viram plano/render real sem curadoria de IA. O resultado é identificado como `MANUAL`, exige revisão humana e não deve ser descrito como seleção inteligente. O modo padrão global é `MANUAL`, `enabled:false`; Travel inicia desabilitado. Publicação permanece `TEST`, com Kill Switch impedindo envio e nenhuma autorização autônoma ativa.

Depois de render COMPLETED, a revisão técnica usa as verificações reais do Media Processing Engine. Revisão visual/editorial por IA somente ocorre com provider pago autorizado/configurado; sem ela o resultado registra `PENDING_HUMAN` e `REQUIRES_REVIEW`. A aprovação humana vincula versão e hash do plano/timeline. Edição invalida aprovação e cancela o draft anterior quando aplicável.
