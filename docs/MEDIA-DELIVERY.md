# Media Delivery Gateway

A documentação Meta atual restringe upload resumível a Facebook Login for Business. Como o fluxo escolhido é Instagram Login, entregar imagem, vídeo e capa via URL HTTPS temporária. Não criar link permanente do MEGA.

Gateway dedicado no loopback3182 expõe GET /social/oauth/instagram/callback, GET/HEAD /media-delivery/{token} e GET /privacy, /terms, /data-deletion; qualquer outra rota retorna404. As páginas legais são texto informativo pessoal, não processadores de webhook de exclusão/deautorização. A API operacional no loopback 3181 permanece autenticada e não recebe rota genérica do Tunnel. Exposição do hostname exige inspeção prévia da configuração existente e não deve modificar serviços de outros projetos.

Antes de emitir URL: conferir seleção explícita do artefato final, manifesto, caminho rendered/, tamanho/tipo/hash, autorização da publicação e reserva no mesmo Storage Toolkit das fases anteriores. Baixar do MEGA e conferir SHA-256; uma segunda política de cache independente é proibida. Limites compartilhados: 40 GiB e piso livre 50 GiB. Somente arquivo preparado é servido, nunca originais, diretório ou credencial MEGA.

Token opaco de 32 bytes (43 caracteres base64url), armazenado somente como SHA-256 no banco, limita acesso a um arquivo e prazo; TTL padrão3600s, configurável de1s a86400s; não é de uso único, pois a Meta pode buscar novamente, usar HEAD ou Range. Responder Content-Type, Content-Length e range válidos, limitar métodos/tamanho/tempo, negar traversal e symlinks e não aceitar URL remota arbitrária. Ocultar token e query de logs, usar Cache-Control privado/no-store e Referrer-Policy no-referrer. A URL é credencial temporária: não colocar em auditoria ou preview compartilhável.

Revogar após processamento remoto seguro ou expiração; manter a URL disponível enquanto a Meta ainda necessita baixar. O worker revoga tokens expirados a cada60s. Em PUBLICATION_UNKNOWN, retém o cache por pelo menos24h e só tenta limpeza quando não há URL válida; o resultado continua ambíguo e nunca é reenviado. Limpeza automática remove somente cache derivado elegível segundo recibos/integridade, liberando a reserva apenas quando seguro. Falha de verificação deve reter artefato/reserva para revisão, não forçar exclusão.

Validação real exige HTTPS público, HEAD/GET/Range e expiração/revogação testados externamente, seguido de download da Meta. Teste local ou mock não comprova acessibilidade da Meta.

Fonte: [Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing), consultada em 05/12/2026.

Se explicitamente aprovado no plano, o gateway também aceita o derivado de transporte scratch/transport-{SHA256_FONTE}.mp4 dentro do diretório da própria publicação, além de inputs. Não expõe scratch arbitrário. O remux copia streams, remove metadados/edit lists e valida novamente formato/hash/tamanho. Token aponta aos bytes de transporte e seu hash, enquanto a proveniência mantém sourceSha256. Cache e scratch continuam na reserva compartilhada; limpeza não altera fonte no MEGA.
