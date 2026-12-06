# Instagram Provider

## Atualização 06/12/2026

Apps novos não recebem mais Instagram Login; o provider suporta os dois modos. Com `login:"unified"`, host `graph.facebook.com`, permissões `instagram_basic` + `instagram_content_publish` (insights: `instagram_manage_insights`), perfil via campos `id,username,name,profile_picture_url` (o nó IG User não expõe `account_type`; ele só existe para contas profissionais, gravado como `PROFESSIONAL`). Endpoints de publicação (`/media`, `/media_publish`, status, `content_publishing_limit`) são os mesmos. A política editorial aceita permissão de publicação de qualquer dos dois modos. Upload resumível continua não implementado; mídia segue por URL temporária do gateway.

Pesquisa oficial consultada em 05/12/2026. Decisão: Instagram API with Instagram Login, host `graph.instagram.com`, Business Login for Instagram e token Instagram User. Atende fotografias, Reels, carrosséis e insights de contas profissionais Business/Creator sem Página Facebook. A escolha atende à preferência do projeto.

| Fluxo | Dependências e decisão |
| --- | --- |
| Instagram Login | Sem Página Facebook; escolhido para a conta própria. |
| Facebook Login | Conta profissional vinculada a Página, permissões Facebook e de Página; não necessário nesta fase. |
| Unified Login | Meta recomenda para novas integrações; usa Facebook Login for Business e token Business Integration System User, sem exigir Página. Reavaliar se upload resumível se tornar necessário. |

Versão configurada: `v26.0`, publicada em 29/07/2026 conforme tabela de versões consultada pela implementação. A página de versionamento já declara `v27.0` como latest; isso não torna v26 inválida. Não atualizar automaticamente por exemplos de documentação. Confirmar acesso da aplicação à versão selecionada antes de conectar; apps novos podem estar impedidos de usar versões anteriores à sua primeira chamada. v25 tem término indicado em julho/2028; não inferir uma data exata de expiração de v26 sem a tabela oficial atualizada.

Escopos mínimos: `instagram_business_basic`, `instagram_business_content_publish`; métricas exigem adicionalmente `instagram_business_manage_insights`. Não solicitar mensagens, comentários, anúncios ou permissões de Página. Permissão solicitada não equivale a concedida: persistir concessões reais do OAuth e validar capacidades. A leitura de permissões expõe esse histórico com liveVerified:false; validação atual consulta perfil/token/tipo profissional, não um endpoint de scopes. Revogação remota e consulta direta de scopes estão CAPABILITY_UNSUPPORTED; desconexão é local e exige revogação manual na interface Instagram.

Fluxo remoto: criar `/{account}/media`, consultar `/{container}?fields=status_code`, publicar `/{account}/media_publish` e confirmar `/{media}`. Carrossel cria filhos com `is_carousel_item=true`, depois pai CAROUSEL. Sem repetir chamada final após timeout ambíguo. Containers expiram em 24 horas; criá-los perto da execução, nunca ao agendar meses antes.

Upload resumível está documentado somente para Facebook Login for Business; o provider Instagram Login recusa essa capacidade explicitamente. Imagens, Reel e capa usam URLs HTTPS temporárias do gateway. Isso é limitação oficial do fluxo escolhido, não falha a contornar.

Fontes oficiais: [plataforma e comparação](https://developers.facebook.com/documentation/instagram-platform), [publicação](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [insights](https://developers.facebook.com/documentation/instagram-platform/insights), [versionamento](https://developers.facebook.com/docs/graph-api/guides/versioning/), [changelog](https://developers.facebook.com/docs/graph-api/changelog/).

Compatibilidade do arquivo é verificada antes de chamar o provider. Remux de transporte é opção explícita do Publication Plan, não transformação oculta feita pela Meta/provider. Fonte e transporte mantêm checksums separados e o original permanece no MEGA. Aceitação real pela Meta depende do teste autenticado autorizado.
