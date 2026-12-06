# Publication Engine

Módulo independente de IA integrado ao código src/ existente. PostgreSQL é a autoridade durável; Redis/BullMQ transporta a fila de publicação isolada da fila de mídia. Dois novos serviços Compose: publication-worker (0,75 CPU/512 MiB) e publication-public (0,5 CPU/384 MiB); a API recebe a imagem da fase2. Worker de publicação separado, fila stt-social-publication e concorrência local/global 1. Gateway público separado da API autenticada; nenhum novo banco ou Redis necessário.

Operação segura: TEST por padrão, kill switch persistente desligado globalmente e por conta; AUTONOMOUS existe somente como valor bloqueado. Validação/dry-run conferem schema e proveniência/metadados do job/manifesto; retornam artifactsInspected:false e readyForRealPublication:false. Podem consultar perfil/limites, mas não fazem mutações remotas. A execução preparada em TEST baixa e verifica bytes, inspeciona mídias e limpa cache; termina em TEST_COMPLETED com simulated:true e auditoria remoteCalls:0. Preview é relatório JSON autenticado com referências aos artefatos, não player de mídia público. TEST não cria containers nem publicação remota. SUPERVISED exige autorização humana, conta válida e todos os bloqueios liberados; configurar OAuth nunca libera esses bloqueios.

Rascunho → validação e preview → aprovação da versão/hash → execução imediata ou agendamento → preparação local → containers remotos → processamento → publicação → confirmação → manifesto e limpeza. Alterar conta, mídia/ordem/hash, legenda, thumbnail ou horário invalida aprovação. Hora é persistida em UTC junto ao timezone IANA; Europe/Rome e America/Sao_Paulo não são offsets fixos. Rejeitar horários locais ambíguos ou inexistentes sem offset explícito.

Aprovação também fica vinculada ao modo TEST/SUPERVISED; trocar modo exige aprovar novamente. Aprovação é específica ao conteúdo e à conta; autorização do Reel não autoriza carrossel. Confirmar conta, conteúdo sintético, legenda, visibilidade e possível distribuição pública antes da chamada final. A API/CLI documenta os comandos efetivos em API.md; exemplos da especificação não são prova de comando implementado.

Uma identidade idempotente e hash do pedido impedem duplicação local. Claims persistentes e advisory lock por publicação, com concorrência global BullMQ 1, serializam execução; fila duplicada não deve criar tentativa extra. Persistir container remoto antes de avançar. Timeout/5xx após media_publish torna resultado UNKNOWN/pendente de reconciliação, nunca justificativa para reenviar cegamente. A reconciliação implementada confirma mídia quando a tentativa já contém remote_id; sem esse ID, consulta o container e retorna humanVerificationRequired:true, mantendo PUBLICATION_UNKNOWN. Não tenta inferir correspondência por legenda/histórico. Somente prova positiva encerra como PUBLISHED. Ausência em uma consulta não prova que a publicação não ocorreu.

Pause persiste a suspensão e impede novas operações de publicação, inclusive jobs que acordarem após reinício. Tentativas remotas iniciadas devem ser reconciliadas. Cancelar um agendamento antes da execução não apaga conteúdo já publicado. Respeitar quota, Retry-After, backoff/jitter e circuit breaker; retries de leitura são diferentes de repetição de mutação final.

Recuperação/rollback: pausar primeiro, manter banco e Redis, reconciliar tentativas em andamento, preservar IDs remotos e credenciais. Reimplantar imagem anterior compatível sem apagar volumes ou reverter migrações destrutivamente. Não usar ./scripts/media-compose.sh down -v, prune ou remover mídia remota. Antes de voltar a SUPERVISED, refazer preview/aprovação quando houver mudança; terminar testes reais em TEST e publicação desabilitada.

A existência do módulo não comprova implantação, OAuth, permissões ou publicação real. Evidências pertencem ao relatório da fase.

## CLI efetiva

No NAS, o comando base é `./scripts/stt-social`. Ele lê a chave interna montada; não copie a chave para a linha de comando. Nos exemplos, substitua ID/ACCOUNT/VERSION/HASH pelos valores retornados pelo backend. O arquivo JSON precisa estar em um volume visível ao container, por exemplo state/publication.json.

```bash
./scripts/stt-social instagram connect
./scripts/stt-social instagram accounts
./scripts/stt-social instagram validate --account ACCOUNT
./scripts/stt-social instagram permissions --account ACCOUNT
./scripts/stt-social publication dry-run --file /data/apps/stt-social/state/publication.json
./scripts/stt-social publication draft --file /data/apps/stt-social/state/publication.json
./scripts/stt-social publication preview --id ID
./scripts/stt-social publication approve --id ID --confirm --version VERSION --hash HASH
# Em TEST: execução preparada real da mídia, chamada final simulada, nenhuma publicação pública.
./scripts/stt-social publication publish --id ID --confirm --version VERSION --hash HASH
./scripts/stt-social publication status --id ID
./scripts/stt-social publication result --id ID
./scripts/stt-social publication history --limit 20 --offset 0
./scripts/stt-social publication cancel --id ID
./scripts/stt-social publication reconcile --id ID
```

`publication approve`, `publish`, `schedule` e `reschedule` exigem `--confirm --version VERSION --hash HASH`. CLI verifica a versão/hash novamente antes de enviar. Não use `--wait` para publicação: a opção genérica de espera da CLI acompanha jobs de mídia; acompanhe `publication status` até estado terminal.

Agendamento: quando o horário/timezone muda, schedule/reschedule alteram o plano, criam nova versão/hash, invalidam a aprovação e retornam requiresApproval:true, sem despachar nessa chamada. Quando os valores já coincidem com o plano aprovado, o mesmo comando pode enfileirar. Primeiro revisar a versão atual para alterar o horário:

```bash
./scripts/stt-social publication schedule --id ID --at "2027-05-10T19:00:00+02:00" --timezone Europe/Rome --confirm --version VERSION --hash HASH
# Em seguida obter NOVA_VERSION/NOVO_HASH do preview e revisar o novo horário.
./scripts/stt-social publication preview --id ID
./scripts/stt-social publication approve --id ID --confirm --version NOVA_VERSION --hash NOVO_HASH
# publish respeita scheduledAt do plano aprovado e enfileira para esse instante.
./scripts/stt-social publication publish --id ID --confirm --version NOVA_VERSION --hash NOVO_HASH
```

Para um teste público especificamente autorizado, habilitar global e conta separadamente, trocar para SUPERVISED e refazer aprovação nesse modo antes de publish. Estes comandos alteram a capacidade de publicar e não são etapa do setup inicial:

```bash
./scripts/stt-social publishing resume --mode SUPERVISED --confirm
./scripts/stt-social publishing resume --account ACCOUNT --confirm
# Depois dos testes reais: suspender conta/global e restaurar TEST.
./scripts/stt-social publishing pause --account ACCOUNT
./scripts/stt-social publishing pause
./scripts/stt-social publishing resume --mode TEST --confirm
./scripts/stt-social publishing settings
```

O último comando deve mostrar mode:TEST e enabled:false; essa verificação ainda não é afirmada como executada no NAS aqui. `publication insights --id ID` só aceita conteúdo PUBLISHED confirmado e persiste snapshot. `instagram refresh --account ACCOUNT` requer token elegível; `instagram disconnect --account ACCOUNT` desconecta localmente, sem revogação remota.

Toolkit: `POST /publication-tools/:tool`, autenticado, encaminha ferramentas tipadas para as mesmas operações de conta/rascunho/aprovação/execução/agendamento/métricas/pausa. `delete_draft` cancela logicamente e preserva histórico; não apaga linha. Nomes e payloads completos pertencem a API.md. Para mutações aprovadas, usar `{id,confirm:true,version,planHash}`; as ferramentas publish_photo/reel/carousel conferem tipo do plano. Não há agente IA nesta fase.

O helper ./scripts/stt-social seleciona explicitamente docker-compose.yml por scripts/media-compose.sh. Não usar Compose sem seleção de arquivo: compose.yaml pertence ao storage da Fase0.

Na criação/atualização do rascunho, o serviço resolve e fixa SHA-256 de todas as referências de mídia/capa. O hash aprovado inclui esses checksums e as opções; bytes/proveniência divergentes bloqueiam execução. Preview expõe options e preparedArtifacts quando existe resultado preparado. Um dry-run não produz esses bytes.

Reel com edit lists falha por padrão com ARTIFACT_EDIT_LISTS. A opção explícita options.transportRemux:true autoriza somente remux de transporte para MP4 em scratch: cópia de streams de vídeo/áudio, sem reencode, remoção de metadados/edit lists e moov inicial. O artefato fonte no MEGA permanece intacto. Alterar a opção muda versão/hash e exige nova aprovação. Resultado/manifesto distinguem sourceSha256 do sha256 dos bytes de transporte e registram transport.operation:lossless_remux. Essa capacidade em código não comprova aprovação ou publicação na Meta.
