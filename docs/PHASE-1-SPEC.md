
# STT Social — Fase 1: Media Processing Engine

## 1. Papel e objetivo

Você atuará como arquiteto de software, engenheiro de processamento multimídia e DevOps responsável pela implementação da Fase 1 do STT Social.

O objetivo é construir um motor de processamento e edição de mídia independente, funcional, extensível e otimizado para os recursos disponíveis no NAS.

O motor será futuramente utilizado por um agente de inteligência artificial responsável pela curadoria de fotografias, edição de vídeos, criação de Reels, carrosséis e publicação de conteúdo no Instagram.

Nesta fase, estamos construindo as ferramentas que o agente utilizará, não o agente em si.

Não entregue apenas um planejamento ou uma implementação parcial. Execute, implemente, implante, teste e valide o funcionamento de ponta a ponta.

## 2. Contexto da infraestrutura

O projeto está hospedado no NAS:

`/data/apps/stt-social`

Hardware e ambiente:

- Intel Core i5-6500, 4 núcleos e 4 threads.
- Intel HD Graphics 530.
- Aproximadamente 16 GB de RAM física.
- Ubuntu 26.04 LTS.
- Docker e Portainer.
- FFmpeg 8.0.1.
- Driver Intel i965.
- VAAPI inicializado corretamente.
- Dispositivo `/dev/dri/renderD128`.
- Grupo render: GID 991, sujeito à confirmação.
- Grupo video: GID 44, sujeito à confirmação.
- Aproximadamente 121,2 GiB disponíveis no armazenamento local.
- Aproximadamente 100 containers existentes.

A codificação H.264 via VAAPI foi identificada como suportada pelo hardware.

A execução efetiva da renderização acelerada ainda precisa ser validada.

### Restrição fundamental

O computador pessoal com a RTX 3060 Ti estará desligado durante a viagem.

Nenhuma funcionalidade obrigatória poderá depender dele.

Todo processamento deverá acontecer no NAS.

## 3. Fase 0 já concluída

A infraestrutura de armazenamento está funcional:

- MEGA autenticado.
- Rclone configurado.
- Estrutura remota criada.
- Scripts de armazenamento implementados.
- Política de cache implementada.
- Integração Docker validada.
- Upload e download testados.
- Integridade SHA-256 validada.
- Testes de resiliência aprovados.
- Health check retornando `healthy`.

Benchmarks realizados:

| Arquivo | Upload | Download |
|---|---|---|
| 10 MB | 0,68 MB/s | 0,73 MB/s |
| 100 MB | 2,02 MB/s | 2,42 MB/s |
| 500 MB | 2,64 MB/s | 9,37 MB/s |

Antes de iniciar:

1. Inspecione o código e a infraestrutura existentes.
2. Leia o README.md e o RELATORIO-FASE-0.md, caso estejam disponíveis.
3. Identifique os contratos dos scripts de armazenamento.
4. Reutilize a implementação existente.
5. Não recrie a integração com o MEGA.
6. Não modifique credenciais.
7. Não quebre funcionalidades previamente validadas.

Caso a documentação não esteja disponível no NAS, inspecione a implementação real.

## 4. Arquitetura proposta

Utilize uma arquitetura modular, com separação entre orquestração, domínio, armazenamento e processamento multimídia.

Stack preferencial:

- Node.js LTS.
- TypeScript.
- NestJS para API e orquestração.
- PostgreSQL para persistência.
- Redis e BullMQ para filas.
- FFmpeg e FFprobe para processamento de vídeo.
- Sharp para processamento de imagens.
- PySceneDetect para detecção de cenas, caso os benchmarks justifiquem sua utilização.
- Docker Compose.
- OpenAPI para documentação dos contratos.

Antes de introduzir novas dependências, avalie a estrutura existente e reutilize componentes compatíveis.

Estrutura lógica sugerida:

```text
stt-social/
├── apps/
│   ├── api/
│   └── media-worker/
├── packages/
│   ├── contracts/
│   ├── media-core/
│   ├── timeline-engine/
│   ├── storage/
│   └── render-providers/
├── infrastructure/
├── scripts/
├── tests/
├── docs/
└── docker-compose.yml
```

Adapte a estrutura sem sobrescrever os componentes da Fase 0.

## 5. Render Providers

Implemente uma abstração independente para renderização:

```typescript
interface RenderProvider {
  name: string;

  detectCapabilities(): Promise<RenderCapabilities>;

  isAvailable(): Promise<boolean>;

  render(
    request: RenderRequest
  ): Promise<RenderResult>;

  cancel(jobId: string): Promise<void>;
}
```

Implementações obrigatórias:

### IntelVAAPIProvider

Provider principal.

- Utilizar `h264_vaapi`.
- Utilizar `/dev/dri/renderD128`.
- Configurar o driver Intel i965.
- Validar permissões dentro do container.
- Utilizar aceleração de decodificação, escala e codificação quando suportadas.
- Utilizar filtros em CPU quando não houver equivalentes compatíveis em hardware.
- Evitar transferências desnecessárias entre CPU e GPU.
- Registrar quais etapas utilizaram aceleração efetivamente.

Não assumir que um encoder listado pelo FFmpeg é suportado pelo hardware.

Validar as capacidades reais do dispositivo.

### LocalCPUProvider

Provider de fallback.

- Utilizar `libx264`.
- Limitar threads.
- Permitir configuração de preset e qualidade.
- Preservar as características esperadas do resultado final.

O fallback deve ocorrer somente em falhas recuperáveis relacionadas ao provider de hardware.

Não utilizar fallback para mascarar timelines inválidas, arquivos corrompidos ou erros de negócio.

### Extensibilidade

Permitir futuras implementações:

- NvidiaNVENCProvider.
- CloudRenderProvider.

Não implementar esses providers nesta fase.

## 6. Benchmark obrigatório da Intel HD 530

Antes de desenvolver o pipeline completo, valide o hardware.

Realize testes dentro do ambiente Docker que será utilizado pelo worker.

Cenários:

| Resolução | FPS | Duração |
|---|---:|---:|
| 1080 × 1920 | 30 | 30 segundos |
| 1080 × 1920 | 30 | 60 segundos |
| 1080 × 1920 | 60 | 60 segundos |
| 2160 × 3840 | 30 | 30 segundos |

Execute os cenários compatíveis utilizando CPU e VAAPI.

Registre:

- Tempo total de processamento.
- FPS de renderização.
- Fator de velocidade do FFmpeg.
- Consumo médio e máximo de CPU.
- Consumo de memória.
- Utilização da GPU, quando mensurável.
- Tamanho do arquivo.
- Codec efetivamente utilizado.
- Impacto sobre os demais serviços.
- Qualidade visual e métricas objetivas, quando aplicáveis.

Utilize configurações comparáveis de bitrate e qualidade sempre que possível.

Diferencie benchmarks sintéticos de testes com gravações reais.

Não considere o teste de 4K um bloqueador para o MVP caso o hardware não suporte satisfatoriamente essa resolução.

O formato prioritário é 1080p vertical.

## 7. Media Toolkit

Implemente ferramentas independentes, com contratos tipados, documentação e testes.

Essas ferramentas serão futuramente disponibilizadas ao agente de IA.

### Inspeção de mídia

`inspect_media`

Identificar:

- Tipo de mídia.
- Duração.
- Resolução.
- Orientação.
- Rotação.
- Codec.
- FPS.
- Bitrate.
- Espaço de cores.
- Faixas de áudio.
- Metadados disponíveis.
- Integridade do arquivo.
- Compatibilidade com o pipeline.

Utilizar FFprobe para vídeos.

### Extração de frames

`extract_frames`

Permitir:

- Extração em timestamps específicos.
- Extração em intervalos regulares.
- Extração por quantidade máxima.
- Redimensionamento.
- Geração de thumbnails.
- Geração de contact sheets.

Evitar extrair todos os frames de um vídeo.

O objetivo futuro será fornecer amostras visuais para modelos multimodais.

### Detecção de cenas

`detect_scenes`

Identificar:

- Mudanças de cena.
- Início e fim de cada segmento.
- Duração.
- Frames representativos.
- Pontuação de confiança, quando disponível.

Avaliar inicialmente os filtros do próprio FFmpeg.

Utilizar PySceneDetect somente quando agregar valor suficiente.

### Análise técnica de qualidade

`analyze_media_quality`

Identificar, por heurísticas:

- Frames escuros.
- Superexposição.
- Desfoque.
- Trechos pretos.
- Silêncio.
- Clipping de áudio.
- Cenas excessivamente curtas.
- Arquivos corrompidos.
- Possíveis duplicatas.

Não utilizar modelos de IA nesta fase.

### Operações de vídeo

Implementar:

- `trim_video`
- `merge_clips`
- `crop_video`
- `resize_video`
- `rotate_video`
- `change_speed`
- `apply_transition`
- `color_grade`
- `add_text`
- `add_music`
- `mix_audio`
- `normalize_audio`
- `generate_thumbnail`

### Operações de imagem

Implementar:

- `inspect_image`
- `resize_image`
- `crop_image`
- `normalize_orientation`
- `adjust_image`
- `generate_thumbnail`
- `create_carousel`

Preservar os arquivos originais.

Remover metadados sensíveis, incluindo coordenadas GPS, dos arquivos destinados à publicação.

## 8. Timeline Engine

O motor de edição deverá funcionar através de instruções declarativas.

O futuro agente não deverá gerar comandos shell ou comandos FFmpeg arbitrários.

Ele deverá produzir uma estrutura JSON validada pelo motor.

Implemente um schema versionado para representar uma edição.

Exemplo:

```json
{
  "schemaVersion": "1.0",
  "projectId": "italia-2027",
  "title": "Um dia em Roma",
  "output": {
    "format": "reel",
    "width": 1080,
    "height": 1920,
    "fps": 30,
    "codec": "h264",
    "container": "mp4",
    "fit": "cover",
    "videoBitrate": "8M"
  },
  "timeline": [
    {
      "id": "clip-01",
      "source": {
        "provider": "mega",
        "path": "library/italia-2027/roma_001.mp4"
      },
      "start": 4.2,
      "end": 9.8,
      "speed": 1.0,
      "transition": {
        "type": "cut",
        "duration": 0
      }
    },
    {
      "id": "clip-02",
      "source": {
        "provider": "mega",
        "path": "library/italia-2027/roma_008.mp4"
      },
      "start": 2.0,
      "end": 8.0,
      "speed": 1.0,
      "transition": {
        "type": "crossfade",
        "duration": 0.5
      }
    }
  ],
  "colorGrading": {
    "preset": "warm_cinematic",
    "intensity": 0.6
  },
  "audio": {
    "ambientVolume": 0.8,
    "musicVolume": 0.25,
    "normalize": true
  },
  "overlays": [
    {
      "type": "text",
      "text": "Roma, Itália",
      "start": 0,
      "end": 3,
      "position": "bottom-center"
    }
  ],
  "render": {
    "provider": "auto",
    "fallback": true
  }
}
```

Implemente:

- Validação de schema.
- Versionamento.
- Validação dos timestamps.
- Validação da duração final.
- Validação de fontes.
- Validação de transições.
- Validação de overlays.
- Validação de parâmetros de áudio.
- Compilação para operações FFmpeg.
- Geração de plano de execução.
- Modo dry-run.
- Estimativa de espaço necessário.
- Identificação de operações incompatíveis.
- Persistência da timeline original.
- Registro do provider efetivamente utilizado.

Nunca interpolar entradas não confiáveis diretamente em comandos shell.

Execute processos utilizando argumentos estruturados e parâmetros permitidos.

## 9. Formatos de saída

### Reels

Formato padrão:

- 1080 × 1920.
- Proporção 9:16.
- 30 FPS.
- H.264.
- MP4.
- Áudio AAC.
- Pixel format compatível com reprodução ampla.
- SDR como padrão.
- Fast start habilitado.
- Bitrate configurável.
- Duração configurável.

O motor deverá aceitar vídeos verticais e horizontais.

Modos de enquadramento:

- Cover.
- Contain.
- Crop.
- Background blur.

Preservar o enquadramento original sempre que possível.

Não deformar imagens para preencher a resolução.

### Carrosséis

Suportar:

- 1080 × 1350, proporção 4:5.
- 1080 × 1080, proporção 1:1.
- Normalização da orientação.
- JPEG em sRGB.
- Qualidade configurável.
- Ordem explícita das fotografias.
- Preservação do enquadramento.
- Manifesto contendo os arquivos produzidos.

Não realizar publicação nesta fase.

## 10. Compatibilidade com Insta360 GO 3S

O projeto será utilizado principalmente com gravações da Insta360 GO 3S.

O pipeline deverá estar preparado para receber:

- Vídeos verticais.
- Vídeos horizontais.
- Vídeos 4K.
- Vídeos com diferentes FPS.
- Vídeos H.264 e HEVC.
- Vídeos com metadados de rotação.
- Vídeos sem áudio.
- Vídeos com diferentes bitrates.

Diferencie arquivos MP4 convencionais, arquivos já exportados pelo aplicativo Insta360 e gravações que dependam de processamento proprietário.

Não assumir que FFmpeg consegue reproduzir funcionalidades proprietárias de estabilização ou reenquadramento.

Caso determinado modo de gravação exija exportação prévia pelo aplicativo Insta360, documente essa limitação.

Não invente compatibilidade.

## 11. Presets de edição

Implemente presets declarativos e configuráveis.

### Travel Cinematic

- Cores levemente quentes.
- Transições discretas.
- Áudio ambiente preservado.
- Contraste moderado.
- Ritmo contemplativo.

### Travel Dynamic

- Cortes mais rápidos.
- Trechos curtos.
- Transições simples.
- Ritmo dinâmico.

### Documentary

- Cores naturais.
- Áudio ambiente prioritário.
- Poucos efeitos.
- Textos informativos opcionais.

### Photo Dump

- Normalização das fotografias.
- Ajustes discretos de cor.
- Enquadramento consistente.
- Preservação da aparência original.

### Minimal

- Cortes secos.
- Sem efeitos.
- Sem alterações significativas de cor.
- Sem música obrigatória.

Os presets não deverão exigir inteligência artificial.

Não incorporar músicas protegidas sem autorização.

Utilizar somente arquivos fornecidos pelo usuário ou materiais com licenciamento adequado.

## 12. Integração com o MEGA

Reutilize integralmente o Storage Toolkit da Fase 0.

Fluxo obrigatório:

1. Receber a solicitação de processamento.
2. Validar os arquivos de origem.
3. Verificar espaço disponível.
4. Reservar espaço no cache.
5. Baixar os arquivos necessários.
6. Verificar integridade.
7. Inspecionar a mídia.
8. Processar a timeline.
9. Renderizar o resultado.
10. Validar o arquivo final.
11. Enviar o resultado ao MEGA.
12. Confirmar a integridade remota.
13. Persistir o manifesto.
14. Liberar os arquivos temporários com segurança.

Nunca modificar ou excluir os arquivos originais.

Utilizar diretórios remotos existentes:

```text
STT-Social/
├── inbox/
├── library/
├── assets/
├── rendered/
│   ├── reels/
│   ├── carousels/
│   └── thumbnails/
└── system/
    └── manifests/
```

Cada job deverá possuir um identificador único.

Evitar sobrescritas acidentais.

Implementar idempotência para que uma tentativa repetida não gere múltiplas cópias desnecessárias.

## 13. Gerenciamento de recursos

O NAS hospeda aproximadamente 100 containers.

O STT Social não poderá prejudicar os serviços existentes.

Configuração inicial sugerida:

```yaml
services:
  media-worker:
    cpus: 2.0
    mem_limit: 2g
    restart: unless-stopped

    devices:
      - /dev/dri/renderD128:/dev/dri/renderD128

    environment:
      LIBVA_DRIVER_NAME: i965
      RENDER_CONCURRENCY: "1"
      RENDER_PROVIDER: auto
      RENDER_FALLBACK: cpu
      FFMPEG_THREADS: "2"
      CACHE_MAX_GIB: "40"
      MIN_FREE_DISK_GIB: "50"
```

A configuração acima é uma referência inicial.

Confirme os grupos e permissões reais do dispositivo antes de configurar `group_add`.

Não utilizar modo privileged.

Implemente:

- Limite de jobs simultâneos.
- Limite de threads.
- Controle de memória.
- Controle de espaço disponível.
- Reserva de cache por job.
- Timeout de processamento.
- Cancelamento de jobs.
- Encerramento seguro de subprocessos.
- Retry com backoff.
- Limpeza segura de arquivos órfãos.
- Controle de prioridade.
- Backpressure.
- Suspensão de novos jobs quando o NAS estiver sobrecarregado.

A política de cache deverá permanecer compatível com a Fase 0.

Não permita que dois processos reservem o mesmo espaço disponível simultaneamente.

## 14. Sistema de filas

Utilize BullMQ ou a infraestrutura de filas compatível já existente.

Filas sugeridas:

```text
media.inspect
media.download
media.analyze
media.render
media.validate
media.upload
media.cleanup
```

Estados dos jobs:

```text
QUEUED
DOWNLOADING
INSPECTING
ANALYZING
PREPARING
RENDERING
VALIDATING
UPLOADING
COMPLETED
FAILED
CANCELLED
```

Cada job deverá possuir:

- ID.
- Tipo.
- Status.
- Progresso.
- Etapa atual.
- Data de criação.
- Data de início.
- Data de conclusão.
- Tentativas.
- Erros estruturados.
- Provider solicitado.
- Provider efetivamente utilizado.
- Recursos consumidos, quando mensuráveis.
- Arquivos de entrada.
- Arquivos de saída.
- Timeline utilizada.

O progresso de renderização deverá utilizar informações reais do FFmpeg, preferencialmente através de `-progress`.

Não simular porcentagens.

Implemente recuperação após reinício do worker.

## 15. API interna

Disponibilize endpoints documentados via OpenAPI.

```text
GET    /health
GET    /media/capabilities
GET    /media/providers

POST   /media/inspect
POST   /media/analyze
POST   /media/frames
POST   /media/scenes

POST   /timelines/validate
POST   /timelines/dry-run

POST   /renders/reel
POST   /renders/carousel

GET    /jobs
GET    /jobs/:id
GET    /jobs/:id/logs
GET    /jobs/:id/result
POST   /jobs/:id/cancel
POST   /jobs/:id/retry
```

Implemente:

- Autenticação interna.
- Validação de entrada.
- Contratos tipados.
- Erros padronizados.
- Paginação.
- Correlation IDs.
- Idempotência.
- Documentação de exemplos.

Não exponha a API publicamente nesta fase.

Não configure Cloudflare Tunnel sem necessidade.

Não desenvolva dashboard.

## 16. Interface CLI

Crie uma interface de linha de comando para operar o motor sem depender de uma interface gráfica.

Exemplos esperados:

```bash
stt-social capabilities

stt-social inspect \
  --source mega:library/test/video.mp4

stt-social frames \
  --source mega:library/test/video.mp4 \
  --interval 5

stt-social scenes \
  --source mega:library/test/video.mp4

stt-social timeline validate \
  --file timeline.json

stt-social timeline dry-run \
  --file timeline.json

stt-social render \
  --file timeline.json

stt-social jobs list

stt-social jobs status \
  --id JOB_ID

stt-social jobs cancel \
  --id JOB_ID
```

Os comandos são contratos sugeridos. Adapte-os à implementação real e documente a utilização.

## 17. Health check e observabilidade

Implemente um health check que agregue:

- API.
- Banco de dados.
- Redis.
- Storage Toolkit.
- MEGA.
- FFmpeg.
- FFprobe.
- VAAPI.
- Provider CPU.
- Provider Intel.
- Espaço disponível.
- Cache utilizado.
- Jobs pendentes.
- Jobs em execução.

Exemplo de contrato:

```json
{
  "status": "healthy",
  "storage": {
    "provider": "mega",
    "connected": true
  },
  "render": {
    "preferredProvider": "intel_vaapi",
    "providers": {
      "intel_vaapi": {
        "available": true,
        "validated": true
      },
      "cpu": {
        "available": true,
        "validated": true
      }
    }
  },
  "queue": {
    "pending": 0,
    "running": 0
  },
  "cache": {
    "usedBytes": 0,
    "limitBytes": 42949672960
  }
}
```

Todos os valores deverão representar o estado real.

Não declarar VAAPI como validado apenas porque o dispositivo existe.

Implemente logs estruturados e métricas úteis para futura integração com o monitoramento STT.

## 18. Testes obrigatórios

### Testes unitários

- Validação de timeline.
- Cálculo de duração.
- Validação de transições.
- Seleção de provider.
- Política de cache.
- Idempotência.
- Validação de caminhos.
- Compilação de argumentos FFmpeg.
- Tratamento de erros.

### Testes de integração

- FFmpeg real.
- FFprobe real.
- VAAPI real.
- CPU fallback real.
- MEGA real.
- Redis.
- PostgreSQL.
- Filas.
- Cancelamento.
- Retry.

### Testes multimídia

Validar:

- Vídeo vertical.
- Vídeo horizontal.
- Vídeo 4K.
- Vídeo HEVC.
- Vídeo sem áudio.
- Vídeo com rotação.
- Vídeos com FPS diferentes.
- Fotografias com orientações diferentes.
- Fotografias com resoluções diferentes.
- Arquivo inválido.
- Arquivo corrompido.
- Timeline inválida.
- Transição incompatível.
- Música opcional.
- Overlay de texto.
- Normalização de áudio.

### Testes de resiliência

Validar:

- Falha de download.
- Falha de upload.
- Falha de renderização.
- Indisponibilidade simulada da GPU.
- Fallback para CPU.
- Espaço insuficiente.
- Reinício isolado do worker.
- Cancelamento durante renderização.
- Job duplicado.
- Recuperação de arquivos temporários.
- Limitação de transferência do MEGA.

Não interromper a rede real do NAS nem os containers existentes.

## 19. Marco principal: Reel de 30 segundos

Este é o principal critério de aceite da Fase 1.

O motor deverá:

1. Identificar cinco vídeos de entrada no MEGA.
2. Baixar os arquivos.
3. Validar os arquivos.
4. Inspecionar as características de cada vídeo.
5. Extrair frames representativos.
6. Detectar cenas.
7. Criar uma timeline determinística utilizando regras simples.
8. Selecionar trechos tecnicamente válidos.
9. Normalizar resolução e orientação.
10. Aplicar cortes.
11. Aplicar pelo menos uma transição.
12. Aplicar um preset de cor.
13. Preservar e normalizar o áudio ambiente.
14. Adicionar um texto de abertura.
15. Renderizar um Reel de 30 segundos.
16. Validar o arquivo produzido.
17. Gerar uma thumbnail.
18. Enviar o Reel e a thumbnail ao MEGA.
19. Persistir a timeline e o manifesto.
20. Limpar o cache temporário.

Resultado esperado:

```text
MEGA/STT-Social/rendered/reels/
└── phase-1-demo/
    ├── reel.mp4
    ├── thumbnail.jpg
    ├── timeline.json
    └── manifest.json
```

Características:

- 1080 × 1920.
- 30 FPS.
- H.264.
- Aproximadamente 30 segundos, com tolerância documentada.
- Reprodução funcional.
- Sem distorções.
- Sem frames pretos inesperados.
- Sem falhas de áudio.
- Renderização acelerada quando disponível.

Caso não existam cinco vídeos pessoais autorizados para teste, gere cinco vídeos sintéticos distintos utilizando FFmpeg.

Não utilize arquivos pessoais sem autorização.

O teste sintético não substitui a validação posterior com gravações reais da Insta360.

## 20. Marco secundário: Photo Dump

Crie um segundo fluxo completo utilizando cinco fotografias.

O motor deverá:

- Importar as fotografias.
- Validar a orientação.
- Normalizar a resolução.
- Aplicar o preset Photo Dump.
- Preservar a aparência natural.
- Gerar imagens em 1080 × 1350.
- Remover metadados sensíveis.
- Organizar a ordem.
- Enviar o resultado ao MEGA.
- Gerar um manifesto.

Resultado esperado:

```text
MEGA/STT-Social/rendered/carousels/
└── phase-1-demo/
    ├── 01.jpg
    ├── 02.jpg
    ├── 03.jpg
    ├── 04.jpg
    ├── 05.jpg
    └── manifest.json
```

## 21. Segurança

- Não expor credenciais do MEGA.
- Não registrar segredos em logs.
- Não utilizar comandos shell gerados pelo usuário.
- Não aceitar caminhos arbitrários fora dos diretórios autorizados.
- Não permitir acesso a arquivos de outros serviços.
- Não executar containers em modo privileged.
- Não montar Docker socket.
- Não publicar arquivos pessoais.
- Não excluir originais.
- Não expor publicamente os resultados.
- Não executar operações destrutivas sem autorização.

## 22. Fora do escopo

Não implementar nesta fase:

- Agente de inteligência artificial.
- LLM.
- APIs multimodais externas.
- Integração com Instagram.
- Postiz.
- Publicação automática.
- Agendamento de posts.
- Dashboard.
- Aplicativo mobile.
- Editor visual de timeline.
- Geração de legendas por IA.
- Geração de músicas.
- Geração de vídeos por IA.
- Reconhecimento facial.
- Renderização em nuvem.
- Dependência da RTX 3060 Ti.

Concentre-se exclusivamente no motor de processamento multimídia.

## 23. Documentação obrigatória

Crie ou atualize:

```text
README.md
docs/ARCHITECTURE.md
docs/MEDIA-TOOLKIT.md
docs/TIMELINE-SCHEMA.md
docs/RENDER-PROVIDERS.md
docs/API.md
docs/OPERATIONS.md
docs/BENCHMARKS.md
docs/INSTA360-COMPATIBILITY.md
RELATORIO-FASE-1.md
```

Documente:

- Arquitetura implementada.
- Decisões técnicas.
- Contratos disponíveis.
- Como executar o projeto.
- Como renderizar um Reel.
- Como criar um carrossel.
- Como utilizar a CLI.
- Como criar novos presets.
- Como adicionar providers.
- Como interpretar logs.
- Como recuperar jobs.
- Limitações conhecidas.
- Resultados dos benchmarks.
- Procedimento de rollback.

## 24. Critérios de aceite

A Fase 1 somente será considerada concluída quando:

- [ ] Infraestrutura da Fase 0 preservada.
- [ ] FFmpeg funcionando dentro do Docker.
- [ ] VAAPI efetivamente testado.
- [ ] Renderização Intel validada ou limitação comprovada.
- [ ] Fallback CPU funcional.
- [ ] Media Toolkit implementado.
- [ ] Timeline Engine implementado.
- [ ] Schema de edição documentado.
- [ ] Filas funcionando.
- [ ] API interna funcionando.
- [ ] CLI funcionando.
- [ ] Integração MEGA funcionando.
- [ ] Política de cache respeitada.
- [ ] Reel de 30 segundos produzido.
- [ ] Reel enviado ao MEGA.
- [ ] Thumbnail produzida.
- [ ] Photo Dump produzido.
- [ ] Manifestos gerados.
- [ ] Testes de resiliência aprovados.
- [ ] Benchmarks registrados.
- [ ] Health check funcional.
- [ ] Documentação concluída.
- [ ] Serviços existentes preservados.
- [ ] Nenhuma dependência do computador pessoal.

Caso algum critério não possa ser atendido, não declare a fase integralmente concluída. Registre a limitação e as evidências.

## 25. Comportamento esperado

Não pare após criar o código.

Não pare após executar o Docker Compose.

Não pare após passar os testes unitários.

Não considere a existência de arquivos como evidência suficiente de funcionamento.

Continue até produzir os artefatos multimídia reais, validar sua integridade e confirmar sua presença no MEGA.

Trabalhe autonomamente, corrigindo os problemas encontrados.

Interrompa somente quando houver:

- Necessidade de autorização humana.
- Operação potencialmente destrutiva.
- Necessidade de contratação de serviço pago.
- Ausência de acesso ao NAS.
- Bloqueio técnico comprovado que não possa ser resolvido com segurança.

Ao finalizar, apresente:

1. Resumo executivo.
2. Arquitetura implementada.
3. Arquivos criados.
4. Containers adicionados.
5. Ferramentas disponíveis.
6. Endpoints disponíveis.
7. Resultados dos benchmarks CPU versus VAAPI.
8. Consumo de recursos.
9. Testes aprovados e reprovados.
10. Caminho remoto do Reel produzido.
11. Caminho remoto do Photo Dump produzido.
12. Estado final do cache.
13. Estado dos serviços existentes.
14. Limitações conhecidas.
15. Pendências para a próxima fase.

Comece agora pela inspeção da Fase 0 e pela validação efetiva da aceleração Intel VAAPI.

Prossiga até concluir a implementação e os testes de ponta a ponta.
