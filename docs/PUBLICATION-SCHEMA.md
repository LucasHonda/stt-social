# Persistência de publicação

PostgreSQL reutilizado, migrações aditivas. Nomes físicos: social_accounts, social_oauth_states, publication_settings, publication_plans, publication_plan_versions, publication_media, publication_approvals, publication_jobs, publication_attempts, publication_remote_containers, published_content, publication_insights, publication_audit_logs e media_delivery_tokens. A credencial cifrada está na coluna token_ciphertext de social_accounts; não existe tabela social_credentials separada. Esta descrição não sugere migração manual.

| Entidade lógica | Dados e invariantes |
| --- | --- |
| Conta social | ID interno/provider/ID externo, username, tipo, concessões reais, conexão, autorização/expiração/última validação, publicação por conta desabilitada inicialmente. |
| Credencial | Token cifrado, conta associada, versão do envelope e metadados de expiração; nunca senha ou segredo em JSON de API. |
| Plano e versões | Conta, PHOTO/REEL/CAROUSEL, legenda/hashtags, mídias ordenadas, thumbnail, manifesto de origem, SHA-256 e horário/timezone. Hash canônico identifica a versão aprovada. |
| Aprovação | Identidade operacional internal-operator (credencial Bearer interna compartilhada), versão/hash, modo, instante e decisão. Não há identidade humana individual comprovada pela chave compartilhada. Mudança material invalida a aprovação anterior. |
| Job e tentativa | Idempotência, estado, claim, tentativas, correlation ID, timestamps, erro estruturado e resultado. Estado ambíguo bloqueia nova publicação. |
| Container remoto | ID Meta, tipo/filhos, tentativa, estado e prazo. Não recriar sem reconciliar o anterior. |
| Conteúdo publicado | ID remoto confirmado, permalink ou null, instante real, conta e hash aprovado. |
| Insights | Snapshots com timestamp e métricas indisponíveis null; nunca substituir ausência por zero. |
| Configuração e auditoria | Kill switch persistente global/conta, modo, atores/operações; sem tokens, códigos, URLs assinadas ou segredos. |
| Entrega de mídia | Token opaco/hash ou assinatura, único artefato final, integridade, tamanho, expiração, revogação e reserva de cache. |

Planos aceitam somente artefatos finais explicitamente selecionados de rendered/, com manifesto/hash verificável. Não aceitar caminho local, URL arbitrária, originais de inbox/library, traversal ou symlinks. IDs externos são strings, não números JavaScript.

Manifesto final referencia artefatos existentes, versão aprovada, ID interno/externo, conta/provider, timestamps, sha256 e permalink quando disponível. Armazenar no MEGA sob system/manifests/publications/; não duplicar o vídeo ou incluir token. Um manifesto PUBLISHED requer confirmação remota, não resposta simulada.

## Publication Plan 1.0

Exemplo estrutural; substituir caminhos pelos artefatos registrados de um único job COMPLETED e manifesto local correspondente. Não é prova de arquivo existente nem autorização para publicar.

```json
{
  "schemaVersion": "1.0",
  "accountId": "instagram-ACCOUNT_ID",
  "type": "REEL",
  "title": "Teste técnico sintético",
  "caption": "STT Social — teste técnico de publicação automatizada.",
  "hashtags": [],
  "media": [{"provider": "mega", "path": "rendered/reels/phase-1-demo/reel.mp4"}],
  "publication": {"mode": "MANUAL_APPROVAL", "scheduledAt": null, "timezone": "America/Sao_Paulo"},
  "options": {"shareToFeed": false}
}
```

PHOTO requer1 JPEG; REEL requer1 MP4 e aceita cover JPEG opcional. CAROUSEL executável requer2–20 JPEG, sem cover separado e sem opções de Reel. `cover` segue o mesmo objeto provider/path. `options.shareToFeed` e `thumbOffset` (milissegundos,0–900000) só se aplicam a Reel. `projectId` e `title` são opcionais. A legenda é NFC, normaliza quebras e trim; legenda incluindo hashtags tem até2200 caracteres. Hashtags não incluem #, até30, apenas letras/números/underscore e sem duplicata insensível a caixa. Ordem das mídias é significativa; duplicatas exatas de caminho são recusadas.

Fontes permitidas no schema: rendered/reels/, rendered/carousels/ e rendered/thumbnails/. O arquivo precisa existir no resultado de exatamente um media_job COMPLETED e bater em hash/tamanho com state/jobs/{job}/manifest.json. Dry-run só faz essa conferência de proveniência; preparação confere tamanho remoto, download, SHA-256 e mídia real. Estado valid:true do dry-run não implica pronta para publicação real.

A execução TEST retorna TEST_COMPLETED, simulated:true e publiclyPublished:false. Em SUPERVISED, PUBLISHED exige GET remoto do ID retornado; PUBLICATION_UNKNOWN mantém bloqueio de reenvio automático. O resultado persistido também informa manifestUploaded e cleanupCompleted, distinguindo confirmação remota da finalização local.

Cada referência de artefato aceita sha256 opcional na entrada; draft/update resolvem o checksum real e o persistem no plano canônico para aprovação. Depois disso, o download precisa corresponder à fonte fixada. Cover também recebe checksum. Não inserir hash inventado no exemplo estrutural acima.

options.transportRemux é opcional e somente de Reel. true autoriza uma derivação temporária de transporte quando o MP4 contém edit lists; false/ausente recusa essa correção automaticamente. Não permite reencode nem alteração do original. publication_media inclui source_sha256 e transport: sha256/size_bytes descrevem os bytes efetivamente preparados; source_sha256 identifica a fonte aprovada. Resultado/manifesto usam sourceSha256, sha256 e transport separados; preview.preparedArtifacts mostra a preparação anterior quando disponível.
