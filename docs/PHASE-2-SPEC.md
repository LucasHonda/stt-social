
# STT Social — Fase 2: Instagram Publisher

## 1. Papel e objetivo

Você atuará como arquiteto de software, engenheiro backend e especialista em integrações com APIs externas, responsável pela implementação da Fase 2 do STT Social.

O objetivo é construir um motor de publicação de conteúdo no Instagram, utilizando exclusivamente os mecanismos oficiais disponibilizados pela Meta.

O motor deverá ser independente de inteligência artificial e disponibilizar ferramentas que serão posteriormente utilizadas pelo agente editorial.

Não entregue apenas planejamento, código isolado ou mocks. Implemente, implante, teste e valide o fluxo de ponta a ponta no NAS.

## 2. Contexto do projeto

O STT Social será um agente editorial autônomo responsável por:

- Organizar fotografias e vídeos pessoais.
- Analisar conteúdo multimídia.
- Selecionar os melhores momentos de viagens.
- Criar Reels.
- Criar Photo Dumps.
- Elaborar legendas.
- Agendar publicações.
- Publicar conteúdo no Instagram.
- Acompanhar métricas.
- Operar autonomamente durante uma viagem à Itália em maio de 2027.

O projeto está localizado no NAS:

`/data/apps/stt-social`

Domínio futuro:

`social.sttsoft.com.br`

O computador pessoal estará desligado durante a viagem. Nenhuma funcionalidade poderá depender dele.

## 3. Estado atual do projeto

### Fase 0 — Cloud Storage Infrastructure

Concluída.

- MEGA autenticado.
- Rclone configurado.
- Storage Toolkit funcional.
- Upload e download validados.
- Verificação SHA-256.
- Política de cache.
- Integração Docker.
- Testes de resiliência.
- Health check funcional.

### Fase 1 — Media Processing Engine

Concluída e implantada.

- FFmpeg e FFprobe.
- Intel HD Graphics 530 com VAAPI.
- Renderização H.264 por hardware validada.
- Timeline Engine.
- Media Toolkit.
- API interna.
- CLI.
- Filas.
- Cancelamento.
- Recuperação de jobs.
- Integração MEGA.
- Geração de Reels.
- Geração de Photo Dumps.

Resultados:

- 19 testes TypeScript aprovados.
- 11 testes de armazenamento aprovados.
- 77 casos multimídia aprovados.
- Cache final de 0 bytes.
- 100 containers anteriores preservados.
- Quatro containers adicionados.

Artefatos disponíveis no MEGA:

```text
STT-Social/rendered/reels/phase-1-demo/
STT-Social/rendered/carousels/phase-1-demo/
```

O Reel possui:

- 30 segundos.
- 1080 × 1920.
- H.264.
- AAC.
- Renderização Intel.

O Photo Dump possui:

- Cinco fotografias.
- JPEG.
- 1080 × 1350.
- sRGB.
- Sem EXIF ou GPS.

Os testes anteriores utilizaram mídia sintética. A validação com gravações reais da Insta360 será realizada posteriormente.

## 4. Inspeção inicial

Antes de implementar:

1. Acesse o NAS.
2. Inspecione `/data/apps/stt-social`.
3. Leia a documentação existente.
4. Leia os relatórios das fases anteriores.
5. Identifique a arquitetura efetivamente implementada.
6. Identifique os contratos de API existentes.
7. Identifique os serviços Docker existentes.
8. Identifique os mecanismos de autenticação interna.
9. Identifique o banco de dados e as filas existentes.
10. Identifique os mecanismos de persistência e gerenciamento de jobs.

Reutilize a infraestrutura existente.

Não crie um novo PostgreSQL, Redis ou sistema de filas se os componentes existentes puderem atender ao novo módulo com isolamento adequado.

Não sobrescreva funcionalidades já implementadas.

Não interrompa os serviços existentes.

## 5. Pesquisa obrigatória da documentação Meta

Antes de escrever a integração, consulte a documentação oficial atualizada da Meta.

Referências iniciais:

- https://developers.facebook.com/docs/instagram-platform/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/

Avalie:

- Instagram API with Instagram Login.
- Instagram API with Facebook Login.
- Requisitos de contas profissionais.
- Contas Creator.
- Contas Business.
- Necessidade de vinculação a uma página do Facebook.
- OAuth.
- Permissões necessárias.
- App Roles.
- Development Mode.
- Live Mode.
- App Review.
- Business Verification.
- Access tokens.
- Renovação de tokens.
- Publicação de imagens.
- Publicação de Reels.
- Publicação de carrosséis.
- Upload resumível.
- Disponibilização de mídia por URL.
- Limites de publicação.
- Rate limits.
- Insights.
- Restrições de conteúdo.

Não utilize endpoints descontinuados.

Não invente permissões ou capacidades.

Não fixe uma versão da Graph API sem verificar sua disponibilidade e ciclo de suporte.

Registre a versão utilizada e a documentação consultada.

### Decisão arquitetural preferencial

Priorize Instagram API with Instagram Login caso ela ofereça todas as funcionalidades necessárias para o STT Social.

O objetivo é reduzir dependências desnecessárias de páginas do Facebook e outras estruturas empresariais.

Caso outro fluxo seja necessário, documente a justificativa.

## 6. Restrições fundamentais

Não utilizar:

- Selenium para controlar o Instagram.
- Playwright para simular publicações.
- Automação de navegador para contornar a API.
- Scraping autenticado.
- APIs privadas ou não oficiais.
- Cookies de sessão extraídos do navegador.
- Engenharia reversa do aplicativo Instagram.
- Bibliotecas que simulem dispositivos móveis.
- Mecanismos de evasão de rate limits.
- Automação de seguidores, curtidas ou comentários.

Toda publicação deverá utilizar mecanismos oficialmente suportados.

Não instalar Postiz nesta fase.

Caso a integração direta apresente um bloqueio, documente a causa antes de propor alternativas.

Não utilizar Postiz como forma de contornar restrições impostas pela Meta.

## 7. Arquitetura do Publication Engine

Implemente um módulo independente de publicação.

Estrutura lógica sugerida:

```text
stt-social/
├── apps/
│   ├── api/
│   ├── media-worker/
│   └── publication-worker/
├── packages/
│   ├── contracts/
│   ├── media-core/
│   ├── timeline-engine/
│   ├── storage/
│   ├── render-providers/
│   ├── publication-core/
│   └── social-providers/
│       └── instagram/
├── infrastructure/
├── scripts/
├── tests/
└── docs/
```

Adapte essa estrutura à arquitetura existente.

Crie uma abstração que permita futuras integrações com outras redes sociais sem modificar o domínio principal.

Exemplo conceitual:

```typescript
interface SocialProvider {
  name: string;

  getCapabilities(): Promise<SocialCapabilities>;

  getProfile(
    accountId: string
  ): Promise<SocialProfile>;

  validatePublication(
    request: PublicationRequest
  ): Promise<ValidationResult>;

  publish(
    request: PublicationRequest
  ): Promise<PublicationResult>;

  getPublicationStatus(
    publicationId: string
  ): Promise<PublicationStatus>;

  getInsights(
    publicationId: string
  ): Promise<PublicationInsights>;
}
```

Implemente somente:

`InstagramProvider`

Não implementar TikTok, YouTube, Facebook ou outras plataformas nesta fase.

## 8. Configuração do aplicativo Meta

Prepare um guia interativo para configurar o aplicativo no Meta for Developers.

Quando houver necessidade de interação humana:

- Informe exatamente qual página devo acessar.
- Forneça o link oficial.
- Informe qual opção devo selecionar.
- Explique qual informação devo preencher.
- Informe qual configuração precisa ser realizada.
- Aguarde somente quando a interação humana for indispensável.

O guia deverá contemplar:

1. Criação do aplicativo.
2. Configuração do produto Instagram.
3. Configuração do caso de uso adequado.
4. Configuração do OAuth.
5. Configuração da URL de callback.
6. Configuração dos usuários de teste.
7. Configuração das permissões.
8. Vinculação da conta profissional.
9. Autorização inicial.
10. Obtenção e armazenamento seguro dos tokens.
11. Validação das permissões concedidas.
12. Identificação das limitações do modo de desenvolvimento.

Não solicite senhas do Instagram.

Não solicite códigos de autenticação no chat.

Não exponha tokens em logs ou documentação.

Caso seja necessário cadastrar URLs públicas de política de privacidade, termos de uso ou exclusão de dados, implemente somente o necessário, com conteúdo verdadeiro e adequado ao projeto.

Não submeta solicitações de App Review ou Business Verification sem minha autorização.

## 9. Gerenciamento de contas

Embora inicialmente exista apenas uma conta pessoal de viagens, prepare o domínio para múltiplas contas.

Cada conta deverá possuir:

- ID interno.
- Provider.
- ID externo.
- Username.
- Nome de exibição.
- Tipo de conta.
- Foto de perfil, quando disponível.
- Permissões concedidas.
- Status da conexão.
- Data de autorização.
- Data de expiração do token, quando aplicável.
- Data da última validação.
- Configurações de publicação.
- Status de publicação automática.

Estados sugeridos:

```text
CONNECTED
EXPIRED
REAUTHORIZATION_REQUIRED
REVOKED
INSUFFICIENT_PERMISSIONS
DISCONNECTED
ERROR
```

Não armazenar senhas.

Criptografar tokens em repouso.

Utilizar uma chave de criptografia externa ao banco de dados, protegida adequadamente.

Implementar renovação de tokens quando oficialmente suportada.

Não presumir que todo token possa ser renovado indefinidamente.

## 10. OAuth e conexão da conta

Implemente o fluxo oficial de autorização.

Requisitos:

- Geração de URL de autorização.
- Validação do parâmetro state.
- Proteção contra CSRF.
- PKCE, quando suportado pelo fluxo escolhido.
- Callback seguro.
- Validação da resposta.
- Troca de código por token.
- Armazenamento criptografado.
- Identificação das permissões concedidas.
- Consulta do perfil conectado.
- Renovação de token.
- Revogação ou desconexão.
- Reautorização.

Caso seja necessário expor uma URL de callback, reutilize o Cloudflare Tunnel existente.

Não exponha toda a API interna.

Exponha exclusivamente as rotas públicas indispensáveis, com as proteções adequadas.

Não altere configurações de outros serviços STT.

## 11. Media Delivery Gateway

Os arquivos produzidos pelo Media Processing Engine estão armazenados privadamente no MEGA.

Precisamos disponibilizá-los à Meta sem tornar o acervo público.

Avalie duas estratégias.

### Estratégia A — Upload oficial direto

Utilizar upload direto ou resumível quando oficialmente suportado pelo tipo de publicação.

Priorize essa estratégia sempre que possível.

### Estratégia B — URL temporária assinada

Quando a API exigir uma URL acessível externamente, implemente um Media Delivery Gateway.

Fluxo:

1. Receber o identificador do artefato.
2. Validar que o artefato está autorizado para publicação.
3. Baixar o arquivo do MEGA.
4. Verificar sua integridade.
5. Reservar espaço no cache.
6. Criar uma URL temporária assinada.
7. Disponibilizar somente aquele arquivo.
8. Permitir que a Meta obtenha o conteúdo.
9. Acompanhar o processamento remoto.
10. Revogar a URL após conclusão ou expiração.
11. Liberar o cache.

Exemplo conceitual:

```text
https://social.sttsoft.com.br/media-delivery/{opaque-token}
```

Requisitos:

- Tokens aleatórios ou assinados criptograficamente.
- HTTPS.
- Expiração configurável.
- Escopo limitado a um arquivo.
- Sem listagem de diretórios.
- Sem exposição de caminhos internos.
- Sem exposição de credenciais do MEGA.
- Content-Type correto.
- Content-Length correto.
- Suporte a requisições Range e HEAD quando necessário.
- Compatibilidade com os mecanismos de download da Meta.
- Logs de acesso sem exposição de segredos.
- Revogação.
- Limpeza automática.
- Limite de tamanho.
- Proteção contra abuso.

Não utilize URLs de uso único se isso impedir tentativas legítimas de download ou processamento da Meta.

Não utilize links públicos permanentes do MEGA.

Não exponha fotografias ou vídeos originais.

Somente artefatos finais explicitamente selecionados poderão ser disponibilizados.

## 12. Publication Toolkit

Implemente ferramentas independentes, tipadas e documentadas.

Essas ferramentas serão utilizadas futuramente pelo agente editorial.

### Contas e capacidades

- `get_instagram_profile`
- `get_account_capabilities`
- `get_account_permissions`
- `get_publication_limits`
- `validate_account_connection`

### Preparação

- `validate_publication`
- `create_draft`
- `update_draft`
- `delete_draft`
- `preview_publication`

### Publicação

- `publish_photo`
- `publish_reel`
- `publish_carousel`

### Agendamento

- `schedule_publication`
- `reschedule_publication`
- `cancel_publication`

### Acompanhamento

- `get_publication_status`
- `list_published_content`
- `get_post_insights`

### Segurança operacional

- `approve_publication`
- `reject_publication`
- `pause_publishing`
- `resume_publishing`

Cada ferramenta deverá possuir:

- Contrato de entrada.
- Contrato de saída.
- Validação.
- Erros estruturados.
- Documentação.
- Testes.
- Registro de auditoria.

Não implementar ferramentas que a API oficial não suporte.

Quando determinada capacidade não estiver disponível, retorne um erro explícito de capability não suportada.

## 13. Contrato declarativo de publicação

Assim como o Timeline Engine recebe um documento declarativo, o Publication Engine deverá receber um Publication Plan.

Exemplo:

```json
{
  "schemaVersion": "1.0",
  "accountId": "instagram-travel",
  "projectId": "italia-2027",
  "type": "REEL",
  "title": "Um dia em Roma",
  "caption": "Alguns momentos pelas ruas de Roma.",
  "hashtags": [
    "Italia",
    "Roma",
    "Travel"
  ],
  "media": [
    {
      "provider": "mega",
      "path": "rendered/reels/example/reel.mp4"
    }
  ],
  "cover": {
    "provider": "mega",
    "path": "rendered/reels/example/thumbnail.jpg"
  },
  "publication": {
    "mode": "MANUAL_APPROVAL",
    "scheduledAt": null,
    "timezone": "America/Sao_Paulo"
  },
  "options": {
    "shareToFeed": true
  }
}
```

Esse documento representa o domínio interno.

Não assumir que todos os campos possuem equivalentes diretos na API Meta.

O provider deverá traduzir somente opções oficialmente suportadas.

Implemente:

- Schema versionado.
- Validação.
- Dry-run.
- Normalização de legendas.
- Validação de hashtags.
- Validação de quantidade de arquivos.
- Validação de tipos de mídia.
- Validação de duração.
- Validação de proporção.
- Validação de tamanho.
- Validação de permissões.
- Validação de limites da conta.
- Verificação de integridade dos artefatos.
- Idempotência.
- Persistência do documento original.
- Histórico de alterações.

A aprovação deverá estar vinculada à versão exata do Publication Plan.

Se a legenda, mídia, conta ou configuração relevante for alterada, invalide a aprovação anterior.

## 14. Tipos de publicação

### Fotografias individuais

Suportar:

- Uma fotografia.
- Legenda.
- Hashtags.
- Metadados permitidos pela API.

### Reels

Suportar:

- Vídeo final renderizado.
- Legenda.
- Hashtags.
- Thumbnail ou configuração de capa, quando suportada.
- Opções de compartilhamento oficialmente disponíveis.
- Processamento assíncrono.
- Consulta de status do container remoto.

### Carrosséis

Suportar:

- Múltiplas fotografias.
- Ordem explícita.
- Legenda única.
- Criação dos itens filhos.
- Criação do container principal.
- Publicação após validação dos itens.

Prepare o domínio para carrosséis mistos de imagens e vídeos, caso suportados, mas priorize os Photo Dumps de fotografias nesta fase.

Os limites deverão ser derivados da documentação atual e das capacidades da conta.

Não fixar limites arbitrários sem justificativa.

## 15. Pipeline de publicação

Implemente o seguinte fluxo:

```text
Publication Plan
       |
       v
Validação de conta e permissões
       |
       v
Validação dos artefatos
       |
       v
Rascunho interno
       |
       v
Aprovação humana
       |
       v
Preparação da mídia
       |
       v
Upload ou URL temporária
       |
       v
Criação do container Meta
       |
       v
Acompanhamento do processamento
       |
       v
Publicação oficial
       |
       v
Confirmação do post
       |
       v
Persistência do ID e permalink
       |
       v
Manifesto no MEGA
       |
       v
Limpeza do cache
```

Estados sugeridos:

```text
DRAFT
VALIDATING
VALIDATION_FAILED
AWAITING_APPROVAL
APPROVED
SCHEDULED
PREPARING_MEDIA
UPLOADING_MEDIA
CREATING_CONTAINER
PROCESSING
READY_TO_PUBLISH
PUBLISHING
PUBLISHED
PUBLICATION_UNKNOWN
FAILED
CANCELLED
REJECTED
```

O estado `PUBLICATION_UNKNOWN` deverá representar situações nas quais a solicitação de publicação foi enviada, mas não foi possível confirmar o resultado.

Não realizar uma nova publicação automaticamente nesses casos.

Primeiro execute reconciliação com o estado remoto.

## 16. Idempotência e prevenção de duplicatas

Este é um requisito crítico.

Uma falha de rede não poderá resultar em dois Reels iguais publicados no perfil.

Implemente:

- Chave de idempotência interna.
- Identificador único de publicação.
- Hash do Publication Plan.
- Hash dos artefatos.
- Registro do container remoto.
- Registro das tentativas.
- Registro da solicitação de publicação.
- Registro do ID remoto retornado.
- Lock distribuído.
- Reconciliação após falhas.
- Recuperação após reinício do worker.

Se a API externa não oferecer garantias de idempotência, não invente essa garantia.

Em situações ambíguas, suspenda a execução e solicite verificação humana.

Priorize evitar duplicatas em vez de tentar publicar a qualquer custo.

## 17. Agendamento

Utilize a infraestrutura BullMQ existente.

O agendamento deverá acontecer no STT Social, independentemente de a Meta oferecer agendamento nativo.

Implemente:

- Publicação imediata.
- Publicação futura.
- Reagendamento.
- Cancelamento antes da execução.
- Persistência.
- Recuperação após reinício.
- Timezones.
- Horário de verão.
- Controle de concorrência.
- Respeito aos limites da API.

Utilize UTC internamente e identificadores IANA para timezones.

Timezones relevantes:

```text
America/Sao_Paulo
Europe/Rome
```

Durante a viagem, o agente poderá operar considerando o horário local da Itália.

Não crie containers de mídia na Meta com antecedência excessiva.

Considere o prazo de validade dos containers conforme a documentação oficial.

## 18. Modos operacionais

Implemente três modos no domínio.

### Test Mode

- Nenhuma publicação real.
- Validação de todos os parâmetros.
- Simulação explícita da chamada final.
- Registro das operações.
- Preview do conteúdo.
- Sem alteração pública do perfil.

### Supervised Mode

- Preparação real.
- Aprovação humana obrigatória.
- Publicação somente após autorização.
- Registro de auditoria.

### Autonomous Mode

- Preparado no domínio para utilização futura.
- Desabilitado nesta fase.
- Não permitir sua ativação nesta fase.

O modo padrão deverá ser Test Mode.

A Fase 2 deverá utilizar Supervised Mode exclusivamente para testes reais autorizados.

## 19. Kill Switch

Implemente um mecanismo global de suspensão de publicações.

Exemplo:

```text
PUBLISHING_ENABLED=false
```

Também permita suspensão por conta.

Quando desativado:

- Nenhuma nova publicação deverá ser iniciada.
- Jobs agendados deverão permanecer suspensos.
- Operações de consulta poderão continuar.
- Rascunhos poderão ser preparados.
- Operações externas já iniciadas deverão ser reconciliadas.
- Nenhuma tentativa deverá contornar o bloqueio.

O Kill Switch deverá ser persistente e sobreviver ao reinício dos containers.

Não depender exclusivamente de uma variável de ambiente que possa ser perdida durante um deploy.

## 20. Persistência e auditoria

Implemente entidades equivalentes a:

```text
social_accounts
social_credentials
publication_plans
publication_plan_versions
publication_media
publication_approvals
publication_jobs
publication_attempts
publication_remote_containers
published_content
publication_insights
publication_audit_logs
publication_settings
media_delivery_tokens
```

Adapte os nomes e relacionamentos à arquitetura existente.

Registre:

- Quem criou a publicação.
- Quem aprovou.
- Quando aprovou.
- Qual versão foi aprovada.
- Qual conta foi utilizada.
- Quais arquivos foram publicados.
- Qual provider foi utilizado.
- Quais operações externas foram realizadas.
- IDs retornados pela Meta.
- Status.
- Erros.
- Permalink, quando disponível.
- Horário efetivo da publicação.

Não armazenar segredos nos registros de auditoria.

## 21. API interna

Estenda a API existente.

Endpoints sugeridos:

```text
GET    /social/providers
GET    /social/accounts
GET    /social/accounts/:id
GET    /social/accounts/:id/capabilities
GET    /social/accounts/:id/permissions
GET    /social/accounts/:id/limits

POST   /social/accounts/instagram/connect
GET    /social/oauth/instagram/callback
POST   /social/accounts/:id/refresh
POST   /social/accounts/:id/disconnect

POST   /publications/validate
POST   /publications/dry-run

POST   /publications/drafts
GET    /publications/drafts
GET    /publications/drafts/:id
PATCH  /publications/drafts/:id
DELETE /publications/drafts/:id

POST   /publications/:id/approve
POST   /publications/:id/reject
POST   /publications/:id/publish
POST   /publications/:id/schedule
POST   /publications/:id/reschedule
POST   /publications/:id/cancel

GET    /publications/:id/status
GET    /publications/:id/logs
GET    /publications/:id/result

GET    /publications/history
GET    /publications/:id/insights

GET    /publishing/settings
POST   /publishing/pause
POST   /publishing/resume
```

Implemente:

- Autenticação.
- Autorização.
- Validação de entrada.
- OpenAPI.
- Paginação.
- Correlation IDs.
- Idempotência.
- Erros padronizados.
- Auditoria.

Somente as rotas indispensáveis ao OAuth e à entrega temporária de mídia poderão ser públicas.

## 22. Interface CLI

Estenda a CLI existente.

Exemplos:

```bash
stt-social instagram connect

stt-social instagram accounts

stt-social instagram profile \
  --account instagram-travel

stt-social instagram capabilities \
  --account instagram-travel

stt-social publication validate \
  --file publication.json

stt-social publication dry-run \
  --file publication.json

stt-social publication draft \
  --file publication.json

stt-social publication preview \
  --id PUBLICATION_ID

stt-social publication approve \
  --id PUBLICATION_ID

stt-social publication publish \
  --id PUBLICATION_ID

stt-social publication schedule \
  --id PUBLICATION_ID \
  --at "2027-05-10T19:00:00+02:00"

stt-social publication status \
  --id PUBLICATION_ID

stt-social publication history

stt-social publishing pause

stt-social publishing resume
```

Os comandos de aprovação e publicação deverão exigir autenticação e confirmação explícita.

A CLI deverá permitir operar a Fase 2 sem depender de um dashboard.

## 23. Preview de publicação

Implemente um mecanismo simples de preview.

Não construir o dashboard completo nesta fase.

O preview deverá apresentar:

- Conta de destino.
- Tipo de publicação.
- Vídeo ou fotografias.
- Ordem do carrossel.
- Legenda.
- Hashtags.
- Thumbnail.
- Data de publicação.
- Timezone.
- Validações.
- Avisos.
- Status de aprovação.

Pode ser implementado como uma página temporária autenticada ou como um relatório local acompanhado dos artefatos.

O preview não deverá publicar nada.

## 24. Insights

Implemente a consulta de métricas oficialmente disponíveis.

Avalie:

- Visualizações.
- Alcance.
- Curtidas.
- Comentários.
- Compartilhamentos.
- Salvamentos.
- Métricas de reprodução.
- Métricas específicas de Reels.

Não assumir que todas as métricas estarão disponíveis para todos os tipos de conta ou publicação.

Utilize `null` para métricas indisponíveis.

Não invente valores.

Persista snapshots históricos.

Esses dados serão futuramente utilizados pelo agente editorial para compreender quais conteúdos tiveram melhor desempenho.

Não implementar otimização por IA nesta fase.

## 25. Gerenciamento de recursos

Preserve as restrições do NAS.

- Cache máximo compartilhado: 40 GiB.
- Espaço livre mínimo: 50 GiB.
- Concorrência inicial de publicação: 1.
- Concorrência inicial de transferência: compatível com a Fase 0.
- Limites de CPU e memória.
- Timeouts.
- Retry com backoff e jitter.
- Respeito a Retry-After, quando fornecido.
- Circuit breaker.
- Controle de rate limits.
- Recuperação após reinício.
- Limpeza de arquivos temporários.

A entrega de mídia para a Meta deverá participar da mesma política de reserva de cache utilizada pelo Media Processing Engine.

Não criar uma segunda política independente que possa ultrapassar os limites globais.

Não manter cópias locais permanentes dos vídeos publicados.

## 26. Health check

Estenda o health check existente.

Exemplo:

```json
{
  "status": "healthy",
  "storage": {
    "provider": "mega",
    "connected": true
  },
  "render": {
    "preferredProvider": "intel_vaapi",
    "available": true
  },
  "publication": {
    "provider": "instagram",
    "configured": true,
    "connectedAccounts": 1,
    "mode": "SUPERVISED",
    "publishingEnabled": false,
    "scheduled": 0,
    "running": 0,
    "failed": 0
  },
  "mediaDelivery": {
    "available": true,
    "activeTokens": 0
  }
}
```

Todos os valores deverão refletir o estado real.

Diferencie:

- Serviço operacional.
- Integração configurada.
- Conta autenticada.
- Permissões disponíveis.
- Capacidade de publicação validada.
- Publicação habilitada.

Um serviço pode estar saudável mesmo com o Kill Switch ativado.

Não declarar a integração validada apenas porque existe um access token.

## 27. Testes obrigatórios

### Testes unitários

- Validação do Publication Plan.
- Validação de tipos de mídia.
- Normalização de legendas.
- Validação de hashtags.
- Aprovação.
- Invalidação de aprovação.
- Agendamento.
- Timezones.
- Idempotência.
- Prevenção de duplicatas.
- Seleção de provider.
- Validação de permissões.
- Kill Switch.
- Expiração de URLs.
- Criptografia de tokens.

### Testes de integração

- OAuth.
- PostgreSQL.
- Redis.
- BullMQ.
- Storage Toolkit.
- Media Processing Engine.
- Media Delivery Gateway.
- Instagram Provider.
- Recuperação de jobs.
- Renovação de tokens, quando suportada.

### Testes de segurança

- URL expirada.
- Token inválido.
- Acesso a arquivo não autorizado.
- Path traversal.
- Tentativa de acessar mídia original.
- Acesso sem autenticação.
- CSRF.
- Exposição de credenciais.
- Reutilização de aprovação invalidada.
- Tentativa de publicar com Kill Switch ativado.

### Testes de resiliência

- Falha de download do MEGA.
- Falha de upload.
- Timeout da Meta.
- Rate limit.
- Token expirado.
- Permissão revogada.
- Container remoto expirado.
- Falha de processamento remoto.
- Reinício do worker.
- Job duplicado.
- Resposta de publicação ambígua.
- Cancelamento de agendamento.

Não interromper a rede real do NAS.

Não reiniciar containers de outros serviços.

Utilize mocks para cenários destrutivos ou impraticáveis, deixando explícito quais testes foram simulados.

## 28. Marco principal — Publicação real de um Reel

Utilize o Reel produzido na Fase 1:

```text
STT-Social/rendered/reels/phase-1-demo/
```

O fluxo deverá:

1. Localizar o manifesto existente.
2. Identificar o Reel.
3. Identificar a thumbnail.
4. Validar os arquivos.
5. Validar a conta conectada.
6. Validar as permissões.
7. Criar um Publication Plan.
8. Criar um rascunho.
9. Gerar um preview.
10. Executar dry-run.
11. Preparar a mídia.
12. Apresentar o conteúdo para aprovação humana.
13. Aguardar minha autorização explícita.
14. Criar os containers remotos necessários.
15. Acompanhar o processamento.
16. Publicar pela API oficial.
17. Confirmar o ID da publicação.
18. Obter o permalink, quando disponível.
19. Confirmar a publicação através da API.
20. Persistir o histórico.
21. Gerar o manifesto.
22. Revogar URLs temporárias.
23. Limpar o cache.

Legenda sugerida para o teste:

```text
STT Social — teste técnico de publicação automatizada.
```

Não publicar automaticamente essa legenda sem minha aprovação.

Não apresentar mídia sintética como uma gravação real da viagem.

Antes da publicação real, informe:

- Username da conta.
- Tipo de publicação.
- Conteúdo.
- Legenda.
- Visibilidade esperada.
- Possibilidade de aparecer no feed ou ser distribuída publicamente.

Uma conta de teste ou uma conta privada não deve ser presumida como compatível com todos os requisitos da API.

Valide isso previamente.

## 29. Marco secundário — Publicação de Photo Dump

Utilize o carrossel produzido na Fase 1:

```text
STT-Social/rendered/carousels/phase-1-demo/
```

O fluxo deverá:

1. Identificar as cinco fotografias.
2. Validar o manifesto.
3. Validar a ordem.
4. Validar dimensões e formato.
5. Criar o Publication Plan.
6. Gerar preview.
7. Executar dry-run.
8. Solicitar aprovação específica.
9. Preparar as mídias.
10. Criar os containers filhos.
11. Criar o container principal.
12. Acompanhar o processamento.
13. Publicar.
14. Confirmar o resultado.
15. Persistir o histórico.
16. Gerar manifesto.
17. Limpar o cache.

A autorização do Reel não constitui autorização para publicar o carrossel.

Solicite aprovação separadamente.

## 30. Manifestos de publicação

Armazene os resultados no MEGA.

Estrutura sugerida:

```text
STT-Social/
├── rendered/
│   ├── reels/
│   └── carousels/
├── published/
│   └── instagram/
│       ├── reels/
│       ├── carousels/
│       └── photos/
└── system/
    └── manifests/
        └── publications/
```

Exemplo:

```json
{
  "publicationId": "internal-id",
  "provider": "instagram",
  "accountId": "instagram-travel",
  "type": "REEL",
  "status": "PUBLISHED",
  "remoteMediaId": "remote-id",
  "permalink": null,
  "sourceArtifact": "rendered/reels/phase-1-demo/reel.mp4",
  "approvedAt": "ISO-8601",
  "publishedAt": "ISO-8601",
  "sha256": "actual-hash"
}
```

Não armazenar access tokens nos manifestos.

Não duplicar os arquivos de vídeo desnecessariamente.

Utilize referências aos artefatos existentes.

## 31. Fora do escopo

Não implementar:

- Agente de inteligência artificial.
- LLM.
- Curadoria automática.
- Seleção inteligente de fotografias.
- Geração de legendas por IA.
- Geração de hashtags por IA.
- Dashboard completo.
- Aplicativo mobile.
- Publicação autônoma sem aprovação.
- Automação de seguidores.
- Automação de comentários.
- Automação de curtidas.
- TikTok.
- YouTube.
- Postiz.
- Renderização em nuvem.
- Dependência do computador pessoal.

## 32. Documentação obrigatória

Crie ou atualize:

```text
README.md
docs/ARCHITECTURE.md
docs/INSTAGRAM-SETUP.md
docs/INSTAGRAM-PROVIDER.md
docs/OAUTH.md
docs/PUBLICATION-ENGINE.md
docs/PUBLICATION-SCHEMA.md
docs/MEDIA-DELIVERY.md
docs/PUBLICATION-SECURITY.md
docs/API.md
docs/OPERATIONS.md
docs/META-LIMITATIONS.md
RELATORIO-FASE-2.md
```

Documente:

- Arquitetura.
- Versão da API Meta.
- Fluxo de autenticação escolhido.
- Permissões necessárias.
- Configuração do aplicativo Meta.
- Configuração da conta profissional.
- Como conectar uma conta.
- Como renovar a autorização.
- Como criar um rascunho.
- Como aprovar.
- Como publicar.
- Como agendar.
- Como cancelar.
- Como consultar insights.
- Como ativar o Kill Switch.
- Como recuperar jobs.
- Como evitar duplicatas.
- Limitações da API.
- Limitações do modo de desenvolvimento.
- Necessidade de App Review, quando aplicável.
- Procedimento de rollback.

Não incluir credenciais.

## 33. Critérios de aceite

A Fase 2 somente será considerada integralmente concluída quando:

- [ ] Infraestrutura da Fase 0 preservada.
- [ ] Media Processing Engine preservado.
- [ ] Documentação oficial da Meta consultada.
- [ ] InstagramProvider implementado.
- [ ] OAuth funcional.
- [ ] Conta profissional conectada.
- [ ] Permissões verificadas.
- [ ] Tokens armazenados com segurança.
- [ ] Publication Toolkit implementado.
- [ ] Publication Plan implementado.
- [ ] Rascunhos funcionando.
- [ ] Preview funcionando.
- [ ] Aprovação humana funcionando.
- [ ] Test Mode funcionando.
- [ ] Supervised Mode funcionando.
- [ ] Autonomous Mode desabilitado.
- [ ] Kill Switch funcionando.
- [ ] Agendamento funcionando.
- [ ] Prevenção de duplicatas funcionando.
- [ ] Recuperação de jobs funcionando.
- [ ] Entrega segura de mídia funcionando.
- [ ] Reel publicado mediante autorização.
- [ ] Photo Dump publicado mediante autorização.
- [ ] IDs remotos confirmados.
- [ ] Manifestos armazenados no MEGA.
- [ ] Insights validados conforme capacidades da conta.
- [ ] Cache limpo.
- [ ] Health check funcional.
- [ ] Testes aprovados.
- [ ] Documentação concluída.
- [ ] Serviços anteriores preservados.
- [ ] Nenhuma dependência do computador pessoal.

Se houver bloqueios relacionados à Meta, App Review, permissões, tipo de conta ou autorização humana, não declare a fase integralmente concluída.

Diferencie claramente:

- Implementação concluída.
- Integração autenticada.
- Testes simulados aprovados.
- Publicação real validada.
- Bloqueios externos pendentes.

## 34. Comportamento esperado do Codex

Não pare após criar o código.

Não pare após criar a estrutura do banco de dados.

Não pare após executar o Docker Compose.

Não pare após passar testes unitários.

Não utilize respostas simuladas como evidência de publicação real.

Continue autonomamente até chegar à etapa em que uma interação humana seja indispensável.

Quando precisar da minha participação, apresente instruções objetivas e específicas.

Após minha interação, retome automaticamente a implementação.

Interrompa somente quando houver:

- Necessidade de autenticação humana.
- Necessidade de configuração manual na Meta.
- Necessidade de aprovação de uma publicação real.
- Necessidade de contratação de serviço pago.
- Operação potencialmente destrutiva.
- Bloqueio técnico comprovado.
- Restrição externa que não possa ser resolvida legitimamente.

## 35. Relatório final

Ao finalizar, apresente:

1. Resumo executivo.
2. Arquitetura implementada.
3. Versão da API Meta utilizada.
4. Fluxo de autenticação escolhido.
5. Permissões concedidas.
6. Capacidades disponíveis.
7. Arquivos criados.
8. Containers adicionados.
9. Endpoints disponíveis.
10. Comandos CLI disponíveis.
11. Testes aprovados e reprovados.
12. Estratégia de entrega de mídia.
13. Resultado da publicação do Reel.
14. Resultado da publicação do Photo Dump.
15. IDs e permalinks, quando disponíveis.
16. Estado final do cache.
17. Consumo de recursos.
18. Estado dos serviços anteriores.
19. Limitações da Meta.
20. Pendências para a Fase 3.

Ao concluir os testes reais, retorne o sistema para Test Mode e mantenha o Kill Switch de publicação desativando novas publicações.

Não deixe publicações automáticas habilitadas.

Comece agora pela inspeção da infraestrutura existente e pela consulta da documentação oficial atualizada da Meta.

Prossiga até concluir o Publication Engine e validar o fluxo real de publicação, respeitando as etapas de autorização humana.
