# Segurança

O dashboard HTTPS em [social.sttsoft.com.br](https://social.sttsoft.com.br) exige sessão de operador; login real no NAS foi validado. O BFF conserva a credencial interna no servidor. A porta administrativa permanece interna/loopback; o gateway permite somente dashboard/BFF, callback OAuth, entrega temporária e páginas legais previstas. Revalide whitelist e respostas não autenticadas após mudanças de rota.

## Sessão, segredos e dados

O BFF valida Origin e CSRF em mutações. Sessões têm limite absoluto de 12 h e inatividade de 30 min; tokens aleatórios ficam por hash no PostgreSQL. Cookies são Secure/HttpOnly/SameSite Strict. Senha usa scrypt em configuração privada; troca invalida sessões anteriores. Login tem limitação persistida de tentativas. A credencial atual do operador deve ser consultada somente pelo titular no registro privado local, nunca copiada para documentação, logs ou screenshots.

Segredos ficam em arquivos privados ou criptografados no banco. A chave social protege credenciais de providers; a chave independente de backup protege snapshots. Preserve ambas em custódia própria. Não coloque chaves em prompts, respostas Settings, repositório ou artefatos públicos. Revogue/rotacione exposição no fornecedor oficial.

Uploads possuem allowlist de extensões, limite de 80 MiB, contagem de bytes, SHA-256 e limite de recebimentos simultâneos; o destino remoto é construído pelo serviço. Previews validam caminhos e integridade, com lease de cinco minutos no cache global. Miniaturas pequenas autenticadas no banco evitam retenção permanente de originais locais.

## Execução editorial e Claude pessoal

Entradas HTTP, caminhos MEGA, JSON de modelo e metadados são dados não confiáveis, sujeitos a contratos/allowlists. O harness usa ferramentas fechadas; conteúdo importado não pode conceder permissão, alterar orçamento/Kill Switch, executar shell, acessar outros serviços, excluir originais ou autorizar publicação.

Claude Code roda como usuário próprio em container dedicado, binário oficial 2.1.332 com GPG/SHA verificados no NAS. O runner usa fila de arquivos privada, sem servidor HTTP e sem credenciais de PostgreSQL, Redis, MEGA ou APIs pagas. Só recebe frames selecionados em mount somente leitura e seu volume de autenticação exclusivo. O modelo não pode ler esse volume: ferramentas shell/escrita/rede/MCP são negadas, leituras têm escopo restrito e diretórios sensíveis são bloqueados. O CLI original precisa ler sua própria autenticação para funcionar; isso não torna tokens disponíveis como ferramenta do modelo.

Login nativo e geração compartilham lock para impedir troca de conta entre verificação e execução. Status é sanitizado; email, tokens, dumps de ambiente e stdout de login não chegam ao dashboard. Variáveis de API/provider alternativo são recusadas e o filho recebe ambiente mínimo. Enable depende de atestação humana de titularidade/extra usage OFF, login/plano elegíveis, heartbeat e política de egress com bootId atual. O marcador comprova configuração externa, não implementa firewall: após reboot, reaplique regras e revalide antes de gerar.

Egress dedicado foi testado no NAS: acesso ao host na porta 22 e PostgreSQL bloqueado; HTTPS público alcançável. Isso não é allowlist de todos os destinos públicos nem prova de isolamento absoluto. Os cerca de 100 serviços preexistentes foram preservados nessa mudança. Não generalize autorização para reiniciar ou alterar serviços compartilhados.

## Publicação, recuperação e evidências

Publicação global continua desabilitada, modo TEST, sem contas Meta conectadas. Login no dashboard, geração de legenda e aprovação editorial não autorizam postagem. Publicação real exige OAuth e aprovação específica da versão/conta/mídia; UNKNOWN exige reconciliação remota, nunca repetição cega. URLs temporárias de entrega não substituem autenticação administrativa.

Compose limita recursos, remove capabilities, usa raiz read-only e usuários sem privilégios, sem Docker socket/privileged. Backup criptografado foi enviado ao MEGA e restaurado em ambiente isolado no teste `1862cbda382c40fe91f6e0dec96b5b00`; isso valida aquela execução, não dispensa backups futuros nem custódia de chaves. Veja [BACKUP-RECOVERY.md](BACKUP-RECOVERY.md).

O monitor real de 24 h foi iniciado (`state/editorial-soak-20261206.jsonl`) e ainda não estava concluído nesta atualização. Não declarar teste prolongado aprovado antes do encerramento. As evidências de análise Claude são sintéticas; render editorial ainda em execução no registro fornecido. Consulte relatórios finais para resultados posteriores. Leia também [CLAUDE-CODE-PROVIDER.md](CLAUDE-CODE-PROVIDER.md) para fronteira de uso pessoal e fontes oficiais.
