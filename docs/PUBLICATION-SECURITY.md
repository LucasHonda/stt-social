# Segurança da publicação

Credenciais nunca devem transitar no chat. Senha e 2FA são usados somente nos domínios oficiais Meta/Instagram. Tokens são obtidos pelo callback e cifrados no PostgreSQL; appSecret e chave AES ficam em arquivos externos 0600 no NAS, config/ 0700 e fora do Git. Não registrar query OAuth, header Authorization, código, state, token, URLs assinadas ou mensagens externas sem sanitização.

A API de operação usa autenticação interna e autorização, inclusive aprovar/publicar/alterar modo. A chave Bearer interna compartilhada identifica o operador como internal-operator nos registros, sem atribuição individual de pessoa. Campo livre não é aceito como prova de identidade. OAuth aplica state aleatório, expirável e de uso único; callback exato, HTTPS e troca server-side. Chave de 32 bytes binários deve sobreviver a redeploy; nunca sobrescrever a chave ao repetir setup.

O gateway deve expor uma lista explícita de rotas indispensáveis. Nenhuma rota genérica de proxy para 3181, filesystem ou MEGA. URLs temporárias são capabilities limitadas a um artefato; validar integridade e expiração, revogar, limitar abuso, manter HEAD/Range seguro. Backups de credenciais e chave precisam de acesso restrito separado do dump.

TEST padrão, publicação global e por conta desabilitada, AUTONOMOUS bloqueado. Aprovação humana vincula hash/versão exatos e expira com alteração material. Validar novamente autorização/kill switch antes de iniciar e imediatamente antes de media_publish. Jobs ambíguos exigem reconciliação e não podem ser reenviados como se fossem uma falha comprovada.

Não submeter App Review ou Business Verification, alterar conta para pública/profissional nem publicar conteúdo real sem a autorização correspondente. Não automatizar navegador Instagram, extrair cookies ou contornar restrições da Meta. O modo de desenvolvimento não torna uma publicação real privada.

Verificações exigidas: autenticação ausente, state falso/expirado/replay, token de entrega inválido/expirado/revogado, HEAD/Range abusivo, traversal/symlink/original, aprovação inválida, modo bloqueado e kill switch após restart. Registrar quais foram reais ou simuladas no relatório.

As referências do plano persistido recebem SHA-256 antes da aprovação, inclusive capa, impedindo trocar bytes mantendo um caminho igual. options.transportRemux:true integra o hash aprovado e permite somente remux derivado em scratch da publicação, sem reencode ou sobrescrita da fonte. Auditoria/manifesto precisam distinguir hash da fonte do hash do transporte; nunca apresentar os dois como o mesmo arquivo. A lista de caminhos servíveis aceita somente inputs preparados ou o nome restrito transport-{hash}.mp4 no scratch próprio.
