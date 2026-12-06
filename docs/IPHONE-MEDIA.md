# Mídias do iPhone: HEIC, HEIF, MOV e Live Photos

## Implementação

O Sharp pré-compilado desta instalação aceitava o container HEIF, mas não decodificava o HEVC dos HEIC do iPhone. Três fotos válidas receberam `QUARANTINED` após falha de integridade do decoder. A quarentena é um estado PostgreSQL: os originais não foram movidos nem removidos no MEGA.

A imagem do aplicativo inclui `heif-thumbnailer`, `libheif-plugin-libde265`, ferramentas libheif e ExifTool dos repositórios Ubuntu. `prepareImageInput` usa `heif-thumbnailer -p`: decodifica a imagem principal, não a miniatura embutida, imagem de profundidade ou arquivos auxiliares. O PNG temporário fica no scratch reservado do job e é reutilizado dentro dele; o original e seu SHA-256 permanecem inalterados. Inspeção, análise técnica, thumbnail, amostras de IA e renderização utilizam esse caminho. Arquivos HEIF também são aceitos no upload.

O processamento continua sem root, sem shell interpolado, com timeout, validação de caminhos e limite de 100 milhões de pixels. A dimensão máxima de trabalho é 8192 pixels; imagens maiores podem ser reduzidas. Limites de segurança do libheif não são desativados. Decodificar HEIC não garante preservação da aparência HDR/Dolby Vision em todos os aparelhos: previews e saídas JPEG são derivados para revisão, não substitutos dos originais.

## Live Photos

Uma Live Photo pode ser exportada como uma foto HEIC/JPEG e um pequeno vídeo MOV. Ambos são arquivos legítimos e podem servir a usos editoriais distintos. O catálogo extrai somente `ContentIdentifier` com ExifTool, registra o papel STILL/MOTION e relaciona imagem/vídeo pelo identificador Apple no mesmo projeto. Não usa nome de arquivo como prova do par e não apaga nem funde arquivos. A biblioteca mostra o papel e informa se o outro arquivo já está catalogado.

MOV continua no pipeline FFmpeg existente. Cada foto/vídeo precisa estar importado no projeto para aparecer como par; pastas externas no MEGA não são importadas automaticamente por esta correção.

## Validação em 06/12/2026

- Suíte geral no NAS: 121 testes, 119 aprovados, dois opcionais ignorados, zero falhas.
- Teste separado com HEIC real do titular: inspeção, análise técnica, conversão, render JPEG 1080×1350, remoção de EXIF e SHA-256 original inalterado.
- O HEIC real continha identificador Apple. Um MOV sintético recebeu o mesmo identificador dentro do diretório temporário: leitura do identificador e inspeção do MOV passaram. O MOV de teste não foi inserido no acervo do titular.
- Cinco verificações PostgreSQL passaram para pares de imagem/vídeo, nomes divergentes, nomes iguais sem identificador e isolamento de projetos. Todas as fixtures foram revertidas por ROLLBACK.
- A recuperação dos três HEIC originais é registrada em `state/iphone-recovery.json`, sem publicação e sem solicitar análise de IA em lote. Consulte esse arquivo para o resultado efetivo, sem presumir conclusão antecipadamente.

## Fontes

- [libheif oficial](https://github.com/strukturag/libheif)
- [Código do thumbnailer: seleção da imagem principal](https://github.com/strukturag/libheif/blob/master/examples/heif_thumbnailer.cc)
- [ExifTool: metadados Apple](https://github.com/exiftool/exiftool/blob/master/lib/Image/ExifTool/Apple.pm)
- [Sharp: formatos de saída e HEIF](https://sharp.pixelplumbing.com/api-output/#heif)

## Conectar pastas existentes do MEGA

`config/source-mounts.json` permite ao operador mapear aliases `library/external/<nome>` para pastas existentes da mesma conta MEGA. O arquivo é privado, fora do Git. A resolução altera somente leituras desse alias; uploads são recusados antes de qualquer acesso remoto, e o restante do armazenamento continua sob a raiz STT-Social. Não há cópia integral, movimento, exclusão ou alteração dos originais.

Os aliases são adicionados às pastas do projeto preservando as anteriores. A descoberta é persistida no PostgreSQL e verifica estabilidade antes de enfileirar. Para acervos grandes, `createDiscovery(..., {analyze:false})` persiste a escolha de catalogação técnica: o worker serial gera metadados/previews, sem solicitar IA em cada arquivo. Análise explícita posterior continua disponível. A fila trabalha no NAS, independentemente do computador pessoal; conectar as pastas não significa que todos os previews já estejam prontos.

A conexão autorizada nesta entrega encontrou 811 arquivos (~40 GB), dos quais 728 são formatos suportados. Foram preservados sem importação 83 arquivos DNG/LRV/ARGB: DNG é RAW sem decoder implementado nesta entrega; LRV e ARGB são arquivos auxiliares deste acervo. Progresso e descoberta estão em `state/iphone-source-connection.json`; inventário privado em `state/mega-source-inventory.json`.

Dezessete testes Python de armazenamento e dois de aliases passaram no NAS/Linux, incluindo bloqueio de escrita e confinamento de caminhos. Os testes Linux com symlinks e fsync de diretório não passam no Windows sem os recursos correspondentes; o ambiente de produção foi a referência para essa validação.

Resultado da recuperação: os três HEIC em quarentena concluíram como REQUIRES_REVIEW, com thumbnail, dimensões, SHA-256 e identificador Apple; caches dos jobs e da prova real liberados. A descoberta das fontes concluiu na segunda passagem, com 728 registros: 686 da primeira pasta e 42 da segunda. Na conferência final havia um arquivo em importação e 727 aguardando a fila; isso não equivale a 728 previews concluídos. O navegador carregou um thumbnail recuperado de 240×320 pixels. Os 100 serviços anteriores foram preservados.

## Live Photos agrupadas na biblioteca

A biblioteca solicita `groupLivePhotos=true`: após os filtros e antes de contar/paginar, o backend oculta o MOV de um par confirmado quando a foto correspondente também está presente nos resultados. Ambos precisam ter identificação Apple e estar tecnicamente prontos/aguardando revisão. Isso preserva MOVs independentes e arquivos ainda não identificados. Filtros específicos, como Vídeos ou busca apenas pelo nome do MOV, continuam permitindo acessar o movimento diretamente.

O cartão da foto oferece **Usar foto** e **Usar movimento**. Trocar a variante altera o preview, os dados exibidos e o ID selecionado; não seleciona os dois arquivos ao mesmo tempo. Os originais permanecem intactos. Outros consumidores do catálogo, incluindo criação de Reels, recebem os arquivos individuais por padrão. Cópias adicionais de fotografias não são apagadas ou fundidas.

Validação: dez testes frontend aprovados; dez verificações PostgreSQL com fixtures transacionais e ROLLBACK para pares, isolamento, paginação e filtros; suíte backend com 119 aprovados e dois testes opcionais ignorados, zero falhas.
