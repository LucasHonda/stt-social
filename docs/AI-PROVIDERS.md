# Providers de IA

O contrato de `src/editorial-ai.ts` oferece geração estruturada, análise de imagens e vídeo por frames. Há dois caminhos implementados: OpenAI Responses e Claude Code nativo para uso pessoal do único titular. `anthropic_api`, Gemini, Ollama e heuristic aparecem como alternativas não implementadas; embeddings também não estão implementados. Não há dependência da GPU do computador pessoal.

## Seleção global e configuração independente

O provider global selecionado é `claude_code`. A configuração pessoal está habilitada, com autenticação Pro verificada e confirmações humanas de uso da assinatura do titular e extra usage desligado. Os fluxos reais de conversa, catálogo, planejamento, render e revisão foram validados. APIs pagas permanecem desabilitadas, com modelos OpenAI vazios e orçamentos zero. O agente segue SUPERVISED e desativado para execução autônoma; jobs explícitos do operador funcionam.

`availableForGeneration` considera o provider global selecionado. Para Claude exige enable, as duas confirmações humanas, login nativo `claude.ai` com plano elegível verificado, autenticação recente, heartbeat do runner, isolamento de egress do boot atual e fila sem pausa. Configuração incompleta retorna estado honesto, sem inventar análise.

## Claude Code pessoal

O binário oficial 2.1.332 foi instalado no NAS e teve assinatura GPG do manifest e SHA-256 verificados. Login humano no CLI original confirmou método `claude.ai` e plano Pro. A integração usa fila privada de arquivos e um runner sem porta HTTP, sem proxy genérico e sem extração/reuso de tokens. O volume de autenticação pertence exclusivamente ao CLI. Não é serviço para terceiros nem compartilhamento de assinatura; veja as ressalvas e fontes oficiais em [CLAUDE-CODE-PROVIDER.md](CLAUDE-CODE-PROVIDER.md).

O runner aceita `sonnet` ou `haiku`; registra alias e modelo resolvido separadamente. Recebe apenas pedido fechado e frames selecionados, até 12 imagens, sem vídeo direto ou originais. A reserva compartilhada de 64 MiB integra a política global de cache; pedidos têm até 16 MiB e no máximo quatro pendentes. Processo serial, timeout configurável de 30–300 s e até duas tentativas apenas quando comprovadamente não houve início da execução. Não há fallback pago, conta alternativa ou aumento automático de concorrência.

Claim durável evita repetição silenciosa após reinício. Execução ambígua vira `UNKNOWN`, bloqueia reutilização automática do hash e exige revisão. Limite de assinatura pausa a fila como `WAITING_SUBSCRIPTION_LIMIT`; autenticação e cobrança bloqueadas têm estados próprios. Não se inventa percentual disponível nem data de renovação. Retomada requer confirmação explícita. Resposta só é aceita após envelope de sucesso e validação local do JSON schema; cache reutiliza resposta validada, sem nova inferência.

Evidência real disponível em 2026-12-06: cinco imagens sintéticas de círculos coloridos identificadas corretamente (5/5), JSON estruturado e reutilização de cache reais; seis frames de três vídeos sintéticos analisados; timeline validada e legenda gerada. O render `dbaf4841-fd26-42e5-b527-1076c73a8175` concluiu no NAS:21s,1080×1920,H.264,IntelVAAPI. A revisão real de três frames confirmou conteúdo/legenda sintéticos, registrou limitações e exigiu revisão humana. Houve também reinício do runner mantendo autenticação Pro. Ainda não houve teste com câmera pessoal.

## OpenAI Responses

Tarefas têm modelos independentes: mediaAnalysis, editorialReasoning, caption, quality e embedding. O registro em código é allowlist versionada; nenhuma tarefa escolhe modelo automaticamente. Consulte Settings e fontes do registro antes de configurar preço/modelo, pois podem mudar. Assinatura de aplicativo não significa créditos de API.

Conexão OpenAI consulta `/v1/models` sem gerar conteúdo; precisa de chave configurada. Geração exige `paidEnabled`, chave, modelo permitido e todos os tetos positivos. Ativação paga exige confirmação humana de custo. Imagens são reduzidas para JPEG até 1024 px e até 12 amostras; vídeo exige frames. Requests usam saída estruturada e `store:false`, sem promessa adicional sobre política de retenção do fornecedor. Chave é criptografada no banco e nunca devolvida completa ao navegador.

Não foram utilizadas APIs pagas nesta validação. Não confunda esse fato com auditoria de fatura ou garantia futura de saldo da assinatura. Veja [AI-COSTS.md](AI-COSTS.md), [SECURITY.md](SECURITY.md) e os relatórios de entrega para evidências e pendências.
