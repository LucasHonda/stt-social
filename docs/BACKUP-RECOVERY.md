# Backup e recuperação

Execute no NAS, em `/data/apps/stt-social`. `scripts/editorial-backup.py` utiliza o mesmo Storage Toolkit da Fase 0 e o helper `./scripts/media-compose.sh`; nunca seleciona o Compose da Fase 0 por inferência.

## Snapshot criptografado

```bash
python3 scripts/editorial-backup.py create --reserve-mib 512
python3 scripts/editorial-backup.py list
python3 scripts/editorial-backup.py verify --id ID_HEXADECIMAL_32_CARACTERES
python3 scripts/editorial-backup.py restore-check --id ID_HEXADECIMAL_32_CARACTERES --restore-database
```

`create` gera `pg_dump -Fc` de `stt_social`, arquiva `config/` e `state/`, preservando modos e proprietários no tar. Perfil, memória, projetos, catálogo, calendário, histórico, autorizações e versões estão no PostgreSQL. Manifestos de jobs estão em `state/`. Originais e renders remotos permanecem no MEGA; este snapshot não os duplica. Redis não é copiado: banco/estado persistido permitem reconciliação das filas; isso não equivale a preservar cada item transitório de Redis. Pause a automação e espere jobs ativos terminarem para um ponto operacional coordenado. `pg_dump` é transacional; arquivos de configuração/estado são lidos sequencialmente e não constituem snapshot de filesystem atômico.

A chave `config/backup-encryption-key` contém 32 bytes aleatórios e deve permanecer `0600`, legível pelo UID 1000 do API. Execute como proprietário do projeto; se o operador usar root, provisione antes a chave com proprietário 1000 e modo 0600 sem imprimi-la. A chave é criada somente quando ausente e nunca incluída no arquivo enviado ao MEGA. Guarde uma cópia independente em cofre seguro/offline, fora do NAS e do destino dos backups. Sem ela não há recuperação. As outras configurações podem conter tokens, chaves de sessão e Rclone: só saem do NAS dentro do envelope AES-256-GCM autenticado. Não use a chave social como chave de backup.

O envelope é `STTBKP01` + nonce de 12 bytes + ciphertext + tag de 16 bytes. Criptografia usa Node `crypto` já instalado no API, com streams, sem instalar biblioteca Python. Um decrypt local e SHA-256 do tar comprovam roundtrip antes do upload. O manifesto remoto contém apenas ID, versão, algoritmo, tamanho e hash do ciphertext. O Toolkit verifica upload por releitura e SHA-256. Só então faz limpeza validada e libera a reserva. O manifesto não substitui a autenticação GCM.

O job `backup-UUID` reserva espaço na contabilidade global (40 GiB e piso de 50 GiB). Dump e tar têm limites inferiores à reserva para acomodar ciphertext, decrypt e releituras de verificação. Aumentar `--reserve-mib` pede capacidade ao mesmo Toolkit, sem cache paralelo. Falhas retêm a reserva e arquivos privados para diagnóstico; não execute limpeza genérica de scratch enquanto não confirmar estado remoto. Locks, recibos, reservas e timestamp transitórios não são restaurados do snapshot. Não há retenção/exclusão automática de backups remotos.

## Ensaio de restauração

`verify` baixa somente o próprio ID validado, verifica o hash, autentica GCM, valida todas as entradas tar e executa `pg_restore --list` no dump. Não extrai configuração em produção. `restore-check --restore-database` adicionalmente cria um banco novo `stt_social_restore_XXXXXXXX`, restaura com `--exit-on-error`, consulta o catálogo e remove somente esse banco no `finally`. Não aponta `pg_restore` para o banco de produção. Sem o flag realiza a verificação estrutural, sem criar banco. A reserva permanece em falha para inspeção.

A validação recusa travessia de caminhos, symlinks/hardlinks, entradas duplicadas, dispositivos, membros fora de `config/`, `state/` e `database.dump`, inclusão da própria chave e expansão acima da reserva. Não há comando de restauração de produção automática. Uma recuperação real exige aprovação específica, imagem compatível, preservação do volume anterior e procedimento individual revisado. Execute o ensaio isolado antes de confiar no backup.

## Recuperação operacional

- Worker: consulte o job e reinicie somente o serviço correspondente com `./scripts/media-compose.sh restart NOME_DO_WORKER`. Aguarde a reconciliação; não reenvie uma publicação ambígua.
- Agente: consulte eventos, limite de tentativas, cancelamento e erro antes de retry. Um pedido alterado gera nova versão; revisão/aprovação anterior não autoriza conteúdo diferente.
- Credenciais: restaure somente a partir do backup autenticado em isolamento; mantenha chave social e chave de backup em custódia separada. Reconecte/rotacione tokens comprometidos no provedor oficial.
- Banco/projeto: ensaie em banco novo antes de promover uma restauração aprovada. Preserve histórico e IDs remotos para evitar duplicatas.
- Publicação pendente: pause publicação; `UNKNOWN` exige reconciliação, nunca repetir o POST final por tentativa.
- Cache: use limpeza de jobs/Toolkit e recibos verificados. Nunca apague toda a pasta cache ou edite `reservations.json` com processos ativos.

As execuções reais de backup/restore e suas evidências devem constar no relatório final. Testes locais de parser/criptografia não comprovam acesso ao MEGA nem restauração no PostgreSQL do NAS.

## Dados transitórios após recuperação

Uploads em `RECEIVED`/`TRANSFERRING`, leases de preview e jobs ativos exigem inspeção do cache e reconciliação com seus registros após restaurar banco/estado. Este backup não copia o cache nem o volume Redis. Uma linha de lease restaurada não comprova que o arquivo local exista. Retome derivados por download verificado e mantenha originais no MEGA; nunca trate uma fila reconstruída como autorização para repetir publicação. Para snapshot consistente com ponto operacional, aguarde transfers/renders e pause automação antes de criar.
