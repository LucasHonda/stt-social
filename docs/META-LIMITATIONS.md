# Limitações Meta e pesquisa oficial

Consulta: 05/12/2026. Estas são restrições documentadas; capacidade real depende da versão, aplicação, conta e concessões verificadas.

| Tema | Regra / tratamento |
| --- | --- |
| Conta | Business ou Creator profissional; setup de testers exige conta pública. Sem suporte a conta pessoal pelo fluxo escolhido. |
| Acesso | Standard para contas próprias/geridas adicionadas ao Dashboard; terceiros exigem Advanced Access. Development Mode limita usuários/ativos, não cria sandbox de publicação. |
| Login | Instagram Login não exige Página. Unified é recomendação atual da Meta; Facebook Login exige Página. |
| Imagem | JPEG, até 8 MB, sRGB, proporção 4:5 a 1.91:1, largura 320–1440. O projeto pode aceitar limites mais conservadores. |
| Reel | MOV/MP4 com moov inicial, H264/HEVC progressive closed GOP 4:2:0, 23–60 FPS, largura até1920, 3 s–15 min, até300 MB, VBR até25 Mbps; AAC até48 kHz mono/estéreo. Preferir9:16. |
| Capa | JPEG até8 MB e sRGB; cortes no feed podem diferir do Reel. |
| Carrossel | Até20 imagens/vídeos conforme guia atual; sem Reels dentro do carrossel. A implementação restringe a2–20 JPEG; mixedCarousels:false. MP4 de carrossel não é capacidade implementada. Primeira imagem influencia corte/proporção. |
| Containers | Expiram em24h; até400 criados por conta em24h móveis. Não criar durante agendamento distante. |
| Quota de publicação | A mesma página afirma100 posts/24h móveis no trecho geral e50/24h no trecho carrossel. Não esconder a contradição: consultar content_publishing_limit com quota_usage/config; se limite não vier, adotar teto local conservador50, e nunca contornar a recusa da Meta. Carrossel conta como um post. |
| Upload resumível | Documentado somente com Facebook Login for Business. Instagram Login usa gateway HTTPS temporário; sem simular rupload compatível. |
| Métricas | Instagram Login tem insights com instagram_business_manage_insights. Disponibilidade varia por tipo/conta/idade; certas métricas de conta exigem100 seguidores. Ausência é null, não0. |
| Direitos | Sem biblioteca automática de músicas licenciadas; publicar somente áudio original/licenciado. Sem filtros/shopping tags neste módulo. |

Reels podem aparecer no feed e ser distribuídos publicamente conforme conta/opções; não prometer visibilidade restrita ou alcance. Desenvolvimento/tester não impede efeito público. Atualizações de regras podem ocorrer mesmo dentro de uma versão. Não usar exemplo v27 como prova isolada de suporte; a página de versionamento consultada também declara v27 latest, enquanto a configuração deste projeto continua v26.0 e deve ser validada com o app real.

Fontes oficiais: [plataforma](https://developers.facebook.com/documentation/instagram-platform), [setup e testers](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app), [publicação e quotas conflitantes](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [especificações de mídia](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media), [insights](https://developers.facebook.com/documentation/instagram-platform/insights), [OAuth e acesso](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login), [versionamento](https://developers.facebook.com/docs/graph-api/guides/versioning/), [changelog](https://developers.facebook.com/docs/graph-api/changelog/).

Pendências externas não devem ser mascaradas: criação/configuração do app, conta profissional pública/tester aceito, consentimento OAuth, escopos reais, disponibilidade de versão, HTTPS público, aprovação específica e resultado remoto. A fase integral depende de Reel e carrossel reais autorizados e confirmados; mocks apenas comprovam cenários simulados.

Arquivos produzidos anteriormente podem conter edit lists, recusadas pelas especificações de Reel mesmo quando o codec/resolução estão corretos. O motor permite remux temporário sem reencode apenas com options.transportRemux:true e nova aprovação; isso não substitui a confirmação real do processamento remoto. Nenhum resultado de teste final novo é afirmado neste documento.
