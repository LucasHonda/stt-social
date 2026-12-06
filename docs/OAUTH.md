# OAuth Instagram

## Login unificado (`login:"unified"` em instagram.json)

Autorização: `https://www.facebook.com/v26.0/dialog/oauth` com `client_id`, `config_id`, `redirect_uri`, `response_type=code`, `override_default_response_type=true` e `state`; sem `scope` (a configuração define as permissões). Troca server-side: `GET https://graph.facebook.com/v26.0/oauth/access_token` (client_id, client_secret, redirect_uri, code). Concessões e validade reais vêm de `GET /debug_token` com token de app; `is_valid` e `app_id` são conferidos, `expires_at=0` grava `token_expires_at` NULL (token de sistema sem validade). Conta: `GET /me/assigned_instagram_accounts`, exige exatamente uma. `settings.login="unified"` na conta seleciona `graph.facebook.com`; refresh retorna `TOKEN_REFRESH_UNSUPPORTED` (token que expira exige novo consentimento). State, cifragem, auditoria e desconexão são os mesmos descritos abaixo. Testes: `tests/publication-oauth-unified.cjs`.

Fonte: [Instagram API with Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started), consultada em 06/12/2026.

O backend inicia o fluxo autenticado; somente o callback OAuth é público. Redirect URI: `https://social.sttsoft.com.br/social/oauth/instagram/callback`. A API operacional permanece no loopback 3181; o gateway público dedicado usa loopback 3182. O Tunnel existente deve ser inspecionado antes de acrescentar somente esse hostname.

O state aleatório tem 32 bytes, seu SHA-256 fica no PostgreSQL por dez minutos e só pode ser consumido uma vez. Ele vincula o callback à solicitação iniciada pela API interna; não há sessão de navegador adicional. Callback rejeita state ausente, divergente, expirado ou reutilizado, inclusive respostas de recusa. Nunca registrar query string, código, state, tokens ou corpo de troca em logs. Não confiar em username fornecido pelo cliente para identificar a conta.

Autorização: `https://www.instagram.com/oauth/authorize`; troca server-side: `https://api.instagram.com/oauth/access_token`; troca long-lived: `https://graph.instagram.com/access_token`; refresh: `https://graph.instagram.com/refresh_access_token`. Callback e troca usam o mesmo redirect_uri. O código oficial dura uma hora e é de uso único; tokens long-lived duram aproximadamente 60 dias, conforme resposta. Refresh exige token long-lived ainda válido e emitido há pelo menos 24 horas. Revogação, expiração ou perda de permissões podem exigir novo consentimento; refresh não é autorização perpétua.

A documentação Business Login consultada em 05/12/2026 não descreve PKCE para esse fluxo. Não inventar parâmetros ou afirmar PKCE validado. A aplicação depende de state, troca server-side e segredo do app.

`config/instagram.json` contém appId, appSecret, redirectUri e apiVersion. `config/social-encryption-key` contém exatamente 32 bytes binários externos ao banco. Token é criptografado AES-256-GCM com IV aleatório e accountId como AAD; arquivos 0600 e diretório 0700. Backups precisam preservar a chave separadamente dos dumps, com controle de acesso. Perda da chave exige reautorizar contas; não gerar chave nova sobre uma existente.

A implementação não usa endpoints de leitura/revogação de permissões sem suporte oficial confirmado para este login: o provider retorna CAPABILITY_UNSUPPORTED. As concessões são as devolvidas na troca OAuth e têm liveVerified:false. validateConnection consulta token/perfil/tipo profissional e compara essas concessões históricas; não prova que cada scope continua concedido. Desconectar apaga a credencial cifrada local e desabilita a conta, retornando remoteRevoked:false e manualRevocationRequired:true. Para revogar também na Meta, o titular deve remover a integração em [Apps and Websites](https://www.instagram.com/accounts/manage_access/). OAuth concluído não habilita publicação. Refresh automático é tentado de hora em hora para contas CONNECTED com menos de sete dias restantes; falha não equivale a renovação confirmada.

Fonte oficial: [Business Login for Instagram](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login), consultada em 05/12/2026.

Setup usa escrita atômica por rename. Como publication-public monta instagram.json e a chave individualmente, o wizard recria exclusivamente esse serviço após --configure, via ./scripts/media-compose.sh e --no-deps --force-recreate. Sem recriação, o mount pode conservar o JSON antigo mesmo quando o arquivo do host mudou. Essa operação não renova consentimento nem habilita publicação.
