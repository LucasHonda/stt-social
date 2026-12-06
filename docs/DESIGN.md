# STT Social — sistema visual do estúdio

O acervo é a superfície principal. A interface usa a linguagem de uma mesa de edição fotográfica: fundo carvão, trilhos compactos, previews grandes com proporção preservada e destaque laranja quente para seleção e ações primárias. Não há imagens de demonstração, métricas inventadas ou conversas simuladas na aplicação.

## Material e composição

- Fotos, vídeos, thumbnails, resultados e eventos vêm somente da API autenticada. Um arquivo sem preview mostra seu estado de processamento.
- Navegação lateral contínua no desktop; gaveta touch em telas menores que 800 px. O seletor de projeto acompanha todas as áreas.
- Home apresenta atividade editorial e revisões antes da infraestrutura. Biblioteca é um grid visual; Workspace une preview, legenda e sequência de mídias; Agent mostra pedidos e eventos de ferramentas persistidos.
- Mês, semana e lista compartilham o fuso do projeto; a visualização pode usar outro fuso sem alterar os dados. Horários inexistentes por mudança de horário de verão são recusados ao agendar.
- Conteúdo editável usa formulários nativos. Perfil editorial, modelos e orçamentos possuem controles próprios. Documentos técnicos e resultados brutos ficam em painéis de detalhes.

## Tokens

Definidos em `apps/web/app/studio.css`, sem carregamento de fontes ou recursos de terceiros:

| Papel | Token | Valor |
| --- | --- | --- |
| Fundo | `--bg` | `#181917` |
| Superfície | `--surface` | `#20211e` |
| Preview | `--canvas` | `#11120f` |
| Texto | `--text` | `#f0f0e9` |
| Texto secundário | `--muted` | `#a1a49a` |
| Ação/seleção | `--accent` | `#f2a35f` |
| Foco | `--focus` | `#ffd5af` |
| Tipografia | `--font-body`, `--font-display` | Segoe UI Variable / Segoe UI / sans-serif |

As famílias instaladas no sistema mantêm o estúdio independente de redes externas. Controles compactos usam ajustes ópticos de espaçamento para alinhar texto e controles nativos. O ícone próprio é um enquadramento tripartido, também usado no login; ele não simula mídias do usuário. Nenhum estado depende exclusivamente de cor. Motion é discreto e desligado por `prefers-reduced-motion`.

## Interação e segurança

- Foco visível em controles; diálogos com nome, Escape, ciclo de Tab e restauração de foco. Controles de sequência possuem alternativas por botão para touch e teclado.
- Mensagens de erro e sucesso usam regiões de status. Carregamento, desconexão, estados vazios e previews indisponíveis são explícitos.
- Modificações de fontes, legenda, timeline e agenda exigem nova aprovação. Aprovação editorial e aprovação/publicação de uma versão são ações diferentes.
- Antes de publicar, o operador revisa conta, legenda, visibilidade, versão e hash. O controle depende de estado real; o sistema inicia pausado em TEST. A interface não habilita publicação real por conta própria.
- IA paga permanece desabilitada até configuração e ação explícita. O seletor usa o registry fornecido pela API, sem escolher um modelo automaticamente e sem oferecer modelos marcados legados para nova seleção.
- O BFF não aceita URL de destino ou proxy arbitrário. Rotas e métodos são fechados; sessão, Origin exata e CSRF precedem mutações. Segredos internos não são enviados ao cliente.
- Sessão e CSRF usam cookies HttpOnly, Secure por padrão e SameSite Strict. Banco guarda hashes; idle de 30 minutos e limite absoluto de 12 horas. Troca de credencial invalida sessões; logout apaga registro e cookies.
- Uploads limitados a 80 MiB, com tamanho declarado e contagem do stream. O recebimento pelo serviço não equivale a sincronização concluída no MEGA. Arquivos maiores usam o aplicativo MEGA.
- PWA sem CacheStorage ou cache de resposta autenticada. O service worker oferece apenas uma mensagem offline estática; acervo, API, senha e páginas privadas não são armazenados para uso offline. Não há promessa de upload contínuo em segundo plano no iOS.

## Operação do web

### Claude Code pessoal

As configurações oferecem Claude Code como opção preferida de assinatura pessoal. OpenAI API continua opcional, com configuração e cobrança próprias; selecionar Claude Code mantém chamadas pagas por API desabilitadas. Não há fallback automático entre provedores. Anthropic API, Gemini, Ollama e heurístico aparecem como não implementados e não podem ser selecionados.

O dashboard consulta somente os estados seguros do runner: autenticação, tipo de assinatura informado, alias e último modelo resolvido, fila, limites, última falha e histórico. Cota, renovação e capacidades não informadas permanecem desconhecidas; o painel não calcula saldo da assinatura nem estima horário de renovação. `nextCheckAt` é apresentado como uma verificação operacional, distinto de renovação oficial.

A autenticação ocorre exclusivamente no terminal com `./scripts/claude-auth.sh`. O painel nunca solicita OAuth, senha, código ou token Claude. Ativar o runner exige autenticação confirmada, atestação de uso somente da assinatura e confirmação de que extra usage foi desativado pelo proprietário na página oficial claude.ai / Settings / Usage. Marcar a caixa não altera cobrança externa. Uma nova verificação após limite desconhecido depende de ação explícita; não há tentativa de habilitar cobranças extras.

As rotas BFF são fechadas em `/editorial/claude/status`, `/history`, `/settings`, `/connection` e `/resume`, com sessão e CSRF nas mutações. Essa interface não comprova autenticação do CLI ou execução multimodal; esses estados devem vir do runner real após teste no NAS. Nenhuma autenticação pessoal Claude nem geração usando assinatura foi realizada pelo agente web.

Build independente: `cd apps/web && npm ci && npm run build`. `npm run typecheck` verifica TypeScript. `infrastructure/Dockerfile.web` usa saída standalone e usuário sem privilégios, porta 3000 (desenvolvimento local 3190). Nenhuma porta pública da API administrativa é necessária.

Variáveis de runtime:

- `DATABASE_URL`: PostgreSQL usado somente para `dashboard_sessions` e `dashboard_login_limits` no BFF; conteúdo de negócio é lido pela API.
- `INTERNAL_API_URL`: `http://api:3180` por padrão.
- `INTERNAL_API_KEY_FILE`: `/run/secrets/internal_api_key`, somente leitura.
- `DASHBOARD_AUTH_FILE`: `/app/config/dashboard-auth.json`, somente leitura.
- `DASHBOARD_ORIGIN`: origem exata `https://social.sttsoft.com.br` por padrão. QA local deve configurar uma origem explícita, como `http://127.0.0.1:3190`.
- `DASHBOARD_COOKIE_SECURE`: padrão seguro; `false` somente para QA HTTP local autorizado.

`scripts/dashboard-setup.sh` solicita uma nova senha e confirmação sem eco, exige 12 caracteres e grava scrypt N=16384, r=8, p=1, dkLen=64, salt e hash hex. Escrita atômica, diretório 0700 e arquivo 0600. Execute com sudo no NAS; o script atribui UID/GID 1000 ao diretório/arquivo quando executado como root (DASHBOARD_UID e DASHBOARD_GID permitem ajustar). O diretório host padrão é /data/apps/stt-social/config/web, montado como /app/config somente leitura no web. Não tornar o arquivo legível por todos. Não existe configuração pública nem senha padrão.

## Evidências e limites

A implementação foi compilada com Next.js 16.5.0, React 19.3.1 e TypeScript 6.0.3, com versões fixadas e lockfile próprio. Typecheck e build inicial passaram; auditoria npm não encontrou vulnerabilidades nas dependências declaradas. O service worker passou na verificação de sintaxe após correção. O vetor gerado pelo script Python foi validado contra scrypt do Node (salt/hash hex compatíveis). Seis verificações HTTP da build de produção confirmaram 401 sem sessão em sessão/overview/media/rota administrativa e 403 para origens não permitidas em login e mutação, com correlation IDs. Isso não substitui testes autenticados de PostgreSQL/CSRF no NAS.

O login foi capturado em Edge headless em 1440 × 900, 834 × 1112 e 390 × 844. Um smoke sintético das nove áreas nesses três tamanhos completou 27 verificações sem pageerror ou overflow horizontal; são respostas interceptadas, não prova dos motores. Home desktop, Studio mobile e Agent tablet foram inspecionados visualmente. O sloplint retornou zero FAIL; a subdivisão espacial e ausência de poster antes do processamento estão registradas como exceções.

QA autenticado contra o NAS, fluxos Meta reais, instalação em iPad/Safari físico, upload em rede móvel e playback de mídias reais exigem validação da integração. Capturas ou testes com respostas interceptadas devem ser identificados como sintéticos, sem representar prova da execução dos motores. Não foi feita implantação pelo agente web.
