# Guia do STT Social

Abra [social.sttsoft.com.br](https://social.sttsoft.com.br) e entre com a credencial de operador fornecida privadamente. O acesso HTTPS e o login real no NAS foram validados. Não compartilhe senha, token interno ou screenshots de configuração sensível. A sessão expira após 30 min de inatividade ou 12 h totais; entre novamente quando necessário.

1. Crie um projeto, escolha fuso/pastas MEGA e salve o perfil editorial.
2. Em Settings, confira provider global, configuração própria do Claude e disponibilidade. OpenAI pago continua sem configuração; nenhum orçamento pago foi autorizado. Claude pessoal já possui login Pro e habilitação própria, e está selecionado globalmente, com disponibilidade real verificada. Habilitação do Claude e seleção global são controles distintos.
3. Envie fotos/vídeos às pastas do projeto e aguarde confirmação de upload ao MEGA. “Recebido no NAS” não significa transferência remota concluída. Configuração pendente não significa análise concluída.
4. Na Biblioteca, filtre e revise duplicatas, privacidade, contexto e localização. Marque favoritos e preferências. Não invente localização a partir de uma análise incerta.
5. Em Criar conteúdo/Studio, selecione mídias e peça Reel ou Photo Dump. O modo manual funciona sem inferência: seleção e legenda ficam a cargo do operador. A criação por IA exige disponibilidade do provider global selecionado.
6. Acompanhe plano, ferramentas, render e erros na atividade. Timeline validada e legenda gerada ainda não significam render terminado. Abra o preview concluído e confira vídeo, áudio, recortes, cor e legenda; solicite ajustes concretos e compare versões.
7. No Workspace, confirme revisão humana da versão correta. Aprovação editorial prepara conteúdo; não publica por si só. Confira conta, modo, fontes, horário e atraso de privacidade antes de qualquer aprovação de publicação.
8. Consulte histórico e status. Nesta entrega, publicação global permanece desabilitada, TEST e sem contas Meta; nenhuma postagem real decorre dos testes. OAuth e autorização específica são necessários para publicar futuramente.

## Claude pessoal, limites e recuperação

O fluxo privado usa o CLI oficial e a assinatura do único titular. Não atende terceiros nem compartilha a conta. Antes de selecionar Claude globalmente após os testes, confira no painel login `claude.ai`, plano verificado, runner vivo, egress válido e fila sem pausa. As confirmações de assinatura própria e extra usage desligado são humanas; mantenha extra usage desligado no serviço oficial. Não configure API key como substituição.

O provider pode analisar imagens reduzidas e frames de vídeo, não vídeo direto. Limite de assinatura pausa a fila; aguarde capacidade e retome explicitamente quando apropriado. Percentual restante e renovação podem ser desconhecidos. AUTH_REQUIRED exige login pelo helper oficial no NAS; não envie credenciais no chat. UNKNOWN exige revisão, pois a execução pode ter ocorrido: não tente contornar com novo pedido duplicado ou outra conta. Falhas e cache aparecem no histórico; cache não representa nova geração.

Valores em dólares eventualmente informados pelo CLI são equivalentes de API, não fatura. Custos financeiros Claude permanecem null; a aplicação não auditou cobrança da conta. Não houve API paga nesta validação. Veja [providers](AI-PROVIDERS.md), [custos](AI-COSTS.md) e [Claude pessoal](CLAUDE-CODE-PROVIDER.md).

## Biblioteca e operação diária

Uploads pelo navegador são em primeiro plano, até 80 MiB; mantenha Safari aberto. Para vídeos maiores, use o aplicativo MEGA e a pasta do projeto. Previews são privados e temporários; reabra para renovar. Analise somente arquivos autorizados. Configuração de câmera, FreeFrame e estabilização proprietária exigem atenção ao [guia Insta360](INSTA360-COMPATIBILITY.md).

A pausa/Kill Switch impede novas publicações segundo política. Não repita post UNKNOWN sem consultar o estado remoto. Falta de cache preserva dados para revisão; não apague originais ou toda a pasta cache para resolver falhas. Perfil e memória podem ser editados; nenhuma preferência concede autorização para gasto, música ou postagem autônoma.

## Estado de validação em 2026-12-06

Claude real identificou cinco imagens sintéticas de círculos coloridos (5/5), produziu JSON validado e passou reutilização de cache; também analisou seis frames de três vídeos sintéticos. Timeline foi validada e legenda gerada. O render `dbaf4841-fd26-42e5-b527-1076c73a8175` concluiu no NAS: 21 segundos, 1080×1920, H.264, Intel VAAPI, com revisão real de frames e legenda pelo Claude. O fluxo completo pelo dashboard também concluiu um Reel independente, disponível no projeto acceptance-final para revisão humana.

Backup criptografado MEGA e restore isolado foram testados (`1862cbda382c40fe91f6e0dec96b5b00`). O monitor real de 24 h em `state/editorial-soak-20261206.jsonl` foi iniciado, ainda pendente de encerramento. Antes da Itália 2027, conclua checklist de viagem, câmera real, inspeção visual/auditiva e acompanhamento prolongado. Consulte [relatório da Fase 1](../RELATORIO-FASE-1.md), [Fase 2](../RELATORIO-FASE-2.md) e [backup](BACKUP-RECOVERY.md) para evidências específicas e atualizações posteriores.

Claude Code é o provider global selecionado e disponível. A conexão Meta foi adiada pelo titular; publicação permanece TEST/desativada e autonomia desativada. No Workspace, a ordem e os cortes dos cartões de Reel definem a timeline salva; um mesmo vídeo pode ter vários segmentos distintos. Adicionar um vídeo inicia um trecho de até cinco segundos.
