# Pesquisa de providers de IA

Verificação documental: 2026-12-05. Nenhuma chamada de geração foi realizada e nenhum custo de API foi observado.

| Provider | Evidência oficial consultada | Decisão operacional |
|---|---|---|
| OpenAI | [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [Responses](https://developers.openai.com/api/reference/resources/responses/methods/create), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) | Primeiro adaptador: JSON Schema estrito, imagens amostradas, respostas sem armazenamento (`store:false`). Texto/imagem; vídeo somente por frames locais. |
| Google Gemini | [Preços da Gemini Developer API](https://ai.google.dev/gemini-api/docs/pricing), [Entendimento de vídeo](https://ai.google.dev/gemini-api/docs/video-understanding), [Structured Outputs](https://ai.google.dev/gemini-api/docs/structured-output) | API alternativa com vídeo nativo. Integração não implementada nesta entrega; não enviar originais automaticamente. |
| Anthropic | [Modelos](https://platform.claude.com/docs/en/models/overview), [Preços](https://platform.claude.com/docs/en/about-claude/pricing) | Alternativa com texto/imagem. Não implementada; confirmar disponibilidade por conta antes de escolher. |

O modelo atual registrado é `gpt-6.1-terra`, documentado com contexto de 1.050.000 tokens e saída de até 128.000. Preços padrão documentados: US$1 por milhão de tokens de entrada e US$5 por milhão de saída. Cache-write de 30 minutos: US$1,25 por milhão. A reserva local utiliza US$1,25 de entrada como teto conservador; o custo calculado após uso continua sendo uma **estimativa**, nunca custo faturado. Não habilitamos ferramentas externas, modo fast, processamento regional, vídeo direto ou fallback automático para outro modelo.

`gpt-4.1-mini-2025-04-14` permanece registrado apenas como opção legada explicitamente marcada deprecated; documentação informa US$0,40/US$1,60 por milhão de entrada/saída. Não é selecionado por padrão. GPT-5 mini também aparece deprecated nas páginas atuais, portanto não foi escolhido como substituto atual.

As páginas de Google e Anthropic são dinâmicas. A página consultada de Google apresenta Gemini 2.5 Flash a US$0,30 de entrada texto/imagem/vídeo; a página consultada da Anthropic apresenta Sonnet 5.5 a US$2/US$10 por milhão. São exemplos de comparação documental, não preços configurados nem contratos adquiridos. A escolha final de fornecedor, modelo e orçamento continua humana. Revalidar preços e modelos antes da viagem em maio de 2027.

## Limites do adaptador implementado

- Desabilitado por padrão, modelos vazios e quatro limites financeiros iguais a zero. Sem chave e autorização paga, gera `CONFIG_REQUIRED` antes de rede.
- Credencial AES-256-GCM usando o arquivo de chave externo existente e AAD `AI:provider`; API de leitura retorna apenas `hasApiKey`.
- Endpoint fixo `https://api.openai.com/v1/responses`; redirects proibidos; timeout de 90 segundos; sem retries automáticos; circuit breaker após três falhas.
- Prompt + schema limitados a 32 KiB. Até 12 imagens, normalizadas a JPEG sem metadados com no máximo 1024×1024. Saída limitada a 8192 tokens.
- Reserva financeira persistida em transação PostgreSQL com advisory lock global antes de qualquer geração. Limites diário e mensal em UTC; projeto e execução cumulativos. Chamadas de catálogo usam escopo estável por projeto/hash.
- Cache separado por projeto, hash de origem, modelo, prompt, schema, imagens e limite de saída. Respostas passam por validação local antes da persistência e leitura.
- Token usage é o uso retornado pelo provider; `costActual` permanece null. A reserva conservadora não é reembolsada automaticamente, inclusive em falhas ambíguas. Isso pode suspender novas chamadas antes do gasto real, intencionalmente.
- GET `/v1/models` serve apenas para testar autenticação, sem gerar conteúdo pago. Essa verificação também não foi executada sem credencial autorizada.

## Validação pendente

Os testes locais usam rede isolada ou mocks explícitos e fixtures sintéticas. Não comprovam qualidade visual/editorial real de nenhum provider. Faltam chave, decisão de orçamento e autorização paga, geração multimodal real, medição de latência/custo, e teste com gravações reais da Insta360. Assinaturas de aplicações de chat não são tratadas como créditos de API.

## Catálogo e derivados

Miniaturas pequenas (JPEG de até 320×320, máximo de 48.000 bytes binários) são persistidas como ativo derivado em `editorial_media.assets`, junto de MIME e SHA-256. Essa persistência é uma decisão explícita de catálogo para a galeria responder sem uma conexão MEGA por imagem; não mantém originais nem vídeos no banco ou cria cache de arquivos separado. Base64 acrescenta cerca de um terço ao tamanho: monitorar crescimento do banco e seu backup conforme o acervo aumenta. A consulta de listagem exclui os bytes base64; o endpoint autenticado de miniatura lê um único item. Previews MP4 silenciosos, de baixa resolução e sem metadados continuam privados no MEGA e usam reservas/limpeza verificada da política global existente.
