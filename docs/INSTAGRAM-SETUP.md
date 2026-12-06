# Configuração humana do Instagram

## Atualização 06/12/2026: login unificado (fluxo atual)

O painel Meta informa que "API setup with Instagram login" não está disponível para apps novos. O fluxo vigente é **Instagram API com login unificado** (Facebook Login for Business + token de usuário do sistema, SUAT). Exige **portfólio empresarial** (gratuito, sem CNPJ/verificação para conta própria) e **não** exige Página do Facebook. Os passos abaixo desta seção descrevem o fluxo Instagram Login, mantido no código para apps antigos (`login` ausente em `instagram.json`).

1. Conta Instagram profissional (Business/Creator) e pública.
2. Meus apps → Criar app → caso de uso **Gerenciar mensagens e conteúdo no Instagram**.
3. Casos de uso → Personalizar → **Configuração da API com login unificado** → vincular portfólio empresarial.
4. **Criar nova configuração**: variação Geral, token SUAT, ativo = sua conta Instagram. Permissões mínimas `instagram_basic`, `instagram_content_publish`; métricas `instagram_manage_insights`. Anotar a Identificação da configuração (`config_id`).
5. Mesma tela, URL de redirecionamento: `https://social.sttsoft.com.br/social/oauth/instagram/callback`.
6. No NAS: `bash scripts/instagram-setup.sh --configure` pede ID do app Meta e Chave secreta (Configurações do app → Básico) e o `config_id`; grava `login:"unified"` e recria somente `publication-public`.
7. `./scripts/stt-social instagram connect`, abrir a URL `facebook.com/.../dialog/oauth` retornada, escolher a conta. Depois `instagram accounts` / `instagram validate --account ACCOUNT`.

Exatamente uma conta Instagram deve estar atribuída à configuração; mais de uma retorna `ACCOUNT_SELECTION_REQUIRED`. Publicação continua em TEST e desabilitada.

Guia consultado em 05/12/2026. Conta conectada, concessões e publicações reais só estão comprovadas quando registradas no relatório de execução. Este guia não afirma que esses passos ocorreram.

O assistente interativo usa a skill wizard. No NAS: `cd /data/apps/stt-social && bash scripts/instagram-setup.sh --guide`. Para gravar credenciais: `bash scripts/instagram-setup.sh --configure`. O guia não publica, não altera o Tunnel, não habilita o kill switch e não envia App Review.

1. No Instagram, confirme que a conta de destino é profissional **Business** ou **Creator**, pública e de sua propriedade/administração. Conta pessoal ou privada não é substituto presumido de conta profissional de teste. Faça login e 2FA somente nas telas oficiais.
2. Abra [Meta App Dashboard](https://developers.facebook.com/apps). O [guia oficial](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) descreve **Create App → Other → Business**, nome STT Social e seu email de contato. A UI pode oferecer casos de uso diferentes; se a rota descrita não aparecer, não selecione outro login por aproximação: confira o guia oficial e registre o bloqueio.
3. Em produtos, **Instagram → Set up → API setup with Instagram login**. A recomendação atual da plataforma é Unified Login, mas o STT Social escolheu Instagram Login por atender publicação e métricas sem Página. Não misture IDs, tokens ou scopes dos dois produtos.
4. Em **App Roles → Roles**, ou na seção Instagram acima, adicione a conta própria como tester/conta Instagram. Aceite o convite na conta Instagram quando a interface o solicitar. O guia exige conta pública para adicioná-la. Standard Access atende contas próprias/geridas adicionadas ao Dashboard; não autoriza atendimento irrestrito a terceiros.
5. Em **3. Set up Instagram business login → Set up / Business login settings**, cadastre exatamente `https://social.sttsoft.com.br/social/oauth/instagram/callback` em **OAuth Redirect URIs**. O domínio/rota precisam estar realmente publicados e testados antes da autorização. Não configure o endpoint interno 3181 como rota pública.
6. Copie **Instagram App ID** e **Instagram App Secret** dessa seção. Digite-os apenas no console do NAS com o wizard; segredo fica oculto e não deve ir ao chat, shell history, screenshot ou log. O App ID Instagram pode diferir do ID geral da aplicação.
7. Configure os escopos `instagram_business_basic`, `instagram_business_content_publish` e `instagram_business_manage_insights` no login, conforme disponibilidade da aplicação. Após OAuth, conferir as concessões reais; não presumir aprovação por estar marcada no Dashboard.
8. Campos de política/termos/exclusão devem apontar às rotas legais realmente implementadas e publicadas: https://social.sttsoft.com.br/privacy, https://social.sttsoft.com.br/terms e https://social.sttsoft.com.br/data-deletion. São páginas informativas de uso pessoal; não são callbacks automatizados. Leia o conteúdo antes de cadastrar; não invente email ou processo de exclusão. Callback de deautorização exige implementação e validação própria; não cadastrar uma página estática fingindo processar signed_request.
9. Inicie a conexão no NAS: `./scripts/stt-social instagram connect`. A mesma base com `instagram accounts`, `instagram validate --account ACCOUNT`, `instagram permissions --account ACCOUNT` e `instagram limits --account ACCOUNT` consulta o resultado. A CLI/API interna exige a credencial Bearer montada; não a copie para argumentos. Abra a URL de autorização retornada; selecione a conta correta e autorize na Meta. Código e token retornam diretamente ao backend. Não use o botão de token manual como substituto da validação OAuth do sistema e não cole tokens no chat.
10. Confira username, tipo de conta, concessões OAuth históricas (liveVerified:false), expiração, limites e consulta atual de perfil. Validação de conexão não confirma em tempo real cada permissão; a API Meta pode recusar uma operação após revogação de scope. Mantenha **TEST**, publicação global desabilitada e autonomia bloqueada. Só depois preparar preview; Reel e carrossel exigem aprovações separadas antes de qualquer publicação pública.

Development Mode e Standard Access restringem os usuários/ativos aceitos. Live Mode não concede automaticamente Advanced Access. Para contas de terceiros, Meta exige Advanced Access/App Review; o processo de publicação do app pode exigir Business Verification. Não submeter nenhum dos dois sem autorização específica. Uma publicação feita por tester ainda pode ser pública no Instagram: Development Mode não é sandbox de feed.

Fontes: [criar app e opções](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app), [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login), [insights e níveis de acesso](https://developers.facebook.com/documentation/instagram-platform/insights), [Business Verification](https://developers.facebook.com/documentation/development/release/business-verification).

O projeto contém compose.yaml (Fase0) e docker-compose.yml (Fases1/2). Use ./scripts/stt-social para CLI e ./scripts/media-compose.sh para serviços; esse helper fixa o arquivo correto. Compose sem -f pode escolher o stack de storage e não encontrar api.

Depois de gravar instagram.json atomicamente, --configure executa `./scripts/media-compose.sh up -d --no-deps --force-recreate publication-public`. Somente o gateway próprio é recriado: seu bind mount individual do JSON precisa apontar ao novo inode. A API e o worker montam o diretório config. Isso não habilita publicação nem recria banco/Redis/mídia. Se falhar, arquivos permanecem gravados e o operador deve corrigir o serviço antes de OAuth.
