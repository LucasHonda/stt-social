# Content Studio

O Studio reúne objetivo, projeto, mídia selecionada, plano, preview, legenda, revisão e versões. Comece com um conjunto pequeno de mídias estáveis e autorizadas, confirme contexto/localização e solicite Reel ou Photo Dump. Acompanhe a execução e abra o resultado do job concluído; um plano sem artefato não é vídeo pronto.

Para Reel, revise abertura, encerramento, ordem/duração dos trechos, enquadramento vertical, transições, áudio e legibilidade. Para Photo Dump, revise seleção, ordem, duplicatas, recortes e coerência. Música exige direitos registrados; a presença de um arquivo não prova licença. Não escolha automaticamente música protegida por aparência de disponibilidade.

Peça alterações concretas e confira a nova versão. Versões mantêm histórico e feedback; aprovação de versão anterior não deve autorizar conteúdo alterado. Revise pessoas/documentos, hospedagem, localização e metadados antes de preparar publicação. Legenda não pode inventar experiências do usuário.

Preparação cria um draft no motor de publicação. Aprovação editorial não significa postagem; consulte modo, conta, agendamento e aprovação específica. TEST prepara/valida sem publicar. OAuth e publicações reais precisam de evidência Meta separada.

## Telas e caminho manual

As áreas atuais são Visão geral, Biblioteca, Criar conteúdo, Workspace, Agente editorial, Calendário, Atividade, Projetos e Configurações. Em Criar conteúdo, selecione projeto/mídias, tipo, duração/preset e instruções. A opção manual envia `manual:true`, permitindo renderização real com escolha do operador sem chamada paga e sem declarar curadoria IA.

O Workspace reúne plano, timeline, legenda, versões, feedback, artefatos e ações de revisão/preparação. A aprovação humana registra versão e hash do conteúdo. Mudança de texto invalida a revisão; troca de fontes/timeline também exige novo render. Um preview de vídeo usa reserva compartilhada e lease temporária, não URL pública permanente. A revisão técnica comprova o job de mídia; sem provider autorizado a revisão editorial é humana, explicitamente pendente.

## Correções do Workspace — 06/12/2026

Fotos e carrosséis editoriais usam enquadramento `cover` 1080×1350, sem preenchimento branco. Há recorte quando a proporção original difere: revise o preview. Isso não altera originais nem posts anteriores.

Seleção manual não executa curadoria nem gera legenda automaticamente. **Gerar legenda com IA** mantém as mídias escolhidas e coloca o texto no formulário para revisão. **Salvar alterações** persiste a legenda e invalida aprovações aplicáveis. Erros da IA são exibidos sem texto fictício.

O painel interpreta o contrato plano da API e consulta `/status` a cada três segundos, sem repetir validações Meta. Exibe estados reais, erros e confirmação de publicação; bloqueia novo envio de publicação confirmada. Solicitação de envio não equivale a confirmação.

Validação da correção: build backend/frontend no NAS, 117 testes backend aprovados/1 opcional ignorado, nove testes frontend aprovados. QA autenticada conferiu conta/formato/aprovação/status reais e bloqueio de reenvio; geração real pelo Claude retornou legenda de 213 caracteres no formulário, sem salvar ou publicar. Os 100 serviços anteriores mantiveram execução.

## Legendas imersivas e nova tentativa

A geração de legenda usa o idioma do projeto (padrão Português-Brasil), descrição breve que evoca a atmosfera da foto e fatos conhecidos, sem inventar lugares ou acontecimentos. A resposta contém descrição e hashtags juntas, com limite validado de 300 caracteres no total. O prompt operacional está em inglês, traduzido do texto solicitado pelo titular, e não autoriza publicar ou aprovar.

**Gerar legenda com IA** pode reutilizar o resultado para os mesmos dados. **Nova tentativa** envia a legenda anterior como referência e um UUID de tentativa, solicita outra redação e produz uma identidade de inferência diferente. Repetir o mesmo pedido/UUID preserva a identidade para deduplicação do provider; não há loop automático para buscar outra resposta. A cota da assinatura é consumida em uma nova execução. O formulário continua exigindo revisão e salvamento explícito.

Prova real no NAS: geração inicial e nova tentativa concluíram em dois jobs nativos distintos, com legendas diferentes (264 e 266 pontos de código Unicode), ambas com hashtags. Repetição do mesmo UUID reutilizou o resultado. A publicação anterior manteve status, versão e hash. Evidência operacional privada: `state/caption-v2-proof.json`. Teste focado do backend, typecheck, build frontend e nove testes frontend passaram.

## Seleção móvel e acompanhamento do catálogo — 06/12/2026

O seletor de criação usa cartões com frame fixo, detalhes fora da imagem e duas colunas no celular. A grade não usa o scroll interno limitado que fazia as linhas se sobreporem no Safari móvel. Há busca, páginas de 12 itens e filtro inicial **Prontas para usar**; **Todas, incluindo a fila** mostra os pendentes com seleção bloqueada. Fotos precisam estar tecnicamente inspecionadas e ter SHA-256 para serem usadas, sem exigir análise visual por IA.

Biblioteca e criação mostram contagem de previews prontos, arquivos na fila, processamento e erros; os dados são consultados a cada dez segundos. Os cartões distinguem **Na fila de preview**, **Baixando original**, **Gerando preview**, **Preview pronto** e falha/quarentena. A análise de IA tem seu próprio estado: não realizada, em andamento, concluída ou falhou. Gerar thumbnail/preview não depende de IA. A biblioteca possui **Mostrar previews prontos** e erros de carregamento da imagem não deixam o cartão vazio silenciosamente.

Validação: 12 testes frontend aprovados, typecheck e builds NAS; 12 verificações PostgreSQL com rollback para agrupamento, disponibilidade e progresso; suíte backend com 119 aprovados e dois opcionais ignorados. QA autenticada em viewport de 390×844: 12 cartões, duas colunas de 148,5px, altura mínima ~189px, nenhuma sobreposição nem overflow horizontal. Seleção de foto real e bloqueio dos pendentes conferidos. O contador alterou de 703 na fila/0 ativos para 702/1 durante a observação, comprovando atualização. O teste é em viewport simulado, não em iPhone físico.
