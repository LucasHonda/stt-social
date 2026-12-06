# Media Intelligence

O catálogo persiste projeto, caminho remoto, tamanho, hash, metadados técnicos, análise, tags, favoritos e status. A descoberta é incremental; polling e estabilidade de tamanho precedem importação. Mesmo tamanho não prova que um upload remoto foi concluído: confirme conclusão no aplicativo MEGA antes de esperar ingestão.

O Media Toolkit existente inspeciona arquivos e gera frames/contact sheets. A análise externa usa amostras reduzidas, não envio indiscriminado dos originais. SHA-256 identifica duplicação exata; avaliações visuais/similaridade não são garantia de detectar todas as cópias ou informações sensíveis. Resultados estruturados são persistidos e reutilizados por hash/modelo.

Localização deve registrar origem e confiança: usuário, metadado, inferência ou desconhecida. Arquitetura parecida não confirma cidade. Scores de qualidade/interesse são estimativas editoriais. Conteúdo sensível exige revisão/quarentena; um detector não substitui inspeção humana. Sem provider autorizado o estado é configuração pendente, sem análise fictícia.

Originais no MEGA não são excluídos pelo catálogo. Exclusão lógica não revoga cópias já publicadas. Compatibilidade completa da Insta360 GO 3S permanece pendente de gravações reais; consulte `INSTA360-COMPATIBILITY.md`.

## Pré-visualização e chegada de arquivos

Miniaturas pequenas, até 48 KiB, podem ficar no PostgreSQL e são entregues por endpoint autenticado. Vídeos e artefatos maiores usam `editorial_preview_leases`: download verificado, reserva no cache global e expiração após cinco minutos sem renovação. O backend permite preview somente de derivados sob `rendered/` ou `system/catalog/`, valida hash quando fornecido e atende Range com `private, no-store`. Não existe acervo permanente de vídeos no NAS por causa do preview; falha de verificação pode reter a reserva para inspeção.

O upload do navegador recebe arquivos em primeiro plano de até 80 MiB no NAS, registra `RECEIVED` e agenda transferência assíncrona verificada para o MEGA. `RECEIVED` não significa upload remoto concluído. Dois recebimentos simultâneos são o limite conservador. Para arquivos maiores use o aplicativo MEGA e a pasta do projeto; não há promessa de upload em background no iOS/Safari.
