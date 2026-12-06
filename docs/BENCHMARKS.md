# Benchmarks — Fase 1

Execução sintética real no NAS, dentro do runtime Ubuntu 26.04 / FFmpeg 8.0.1 / i965-shaders. Container não root, dispositivo renderD128, 2 CPUs e 2 GiB. Nenhuma gravação real de câmera foi usada.

## Comparação CPU e Intel

Fontes testsrc2 geradas a cada execução; H.264, 8 Mb/s, maxrate 8 Mb/s e buffer 16 Mb. CPU libx264 veryfast, duas threads; Intel h264_vaapi. Mesma geometria, FPS e duração. CPU inclui geração sintética, filtros/conversão e encode. Percentuais são por núcleo (200% corresponde a dois núcleos), amostrados por /proc a cada 0,5 s; máximos curtos podem refletir alinhamento da amostragem/quota. RSS é do processo FFmpeg, não memória total da GPU/servidor.

| Formato | FPS | Duração s | Provider | Tempo s | FPS render | Velocidade | CPU média/máx % | Pico RSS MiB | Arquivo MB | SSIM* |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 1080×1920 | 30 | 30 | intel_vaapi | 6.512 | 138.21 | 4.607× | 140.51/179.81 | 126.71 | 30.74 | 0.997375 |
| 1080×1920 | 30 | 30 | cpu | 17.543 | 51.30 | 1.710× | 186.52/205.79 | 336.56 | 30.73 | 0.997474 |
| 1080×1920 | 30 | 60 | intel_vaapi | 13.524 | 133.10 | 4.437× | 134.36/183.85 | 127.19 | 61.04 | 0.997375 |
| 1080×1920 | 30 | 60 | cpu | 32.598 | 55.22 | 1.841× | 193.10/209.59 | 336.90 | 60.72 | 0.997477 |
| 1080×1920 | 60 | 60 | intel_vaapi | 25.561 | 140.84 | 2.347× | 144.65/189.86 | 127.29 | 60.04 | 0.990854 |
| 1080×1920 | 60 | 60 | cpu | 57.626 | 62.47 | 1.041× | 192.21/211.82 | 336.04 | 60.52 | 0.992033 |
| 2160×3840 | 30 | 30 | intel_vaapi | 22.570 | 39.88 | 1.329× | 164.98/199.82 | 316.95 | 30.06 | 0.983505 |
| 2160×3840 | 30 | 30 | cpu | 53.161 | 16.93 | 0.564× | 189.39/215.84 | 1111.95 | 30.61 | 0.985628 |

* SSIM dos primeiros três segundos contra a mesma fonte testsrc2; maior é melhor. Não mede preferência artística nem estabilização de câmera. Os oito arquivos tiveram H.264/yuv420p confirmado por FFprobe. Todos os oito cenários passaram; 4K é tecnicamente possível neste teste, mas o formato prioritário permanece 1080p vertical.

## Decodificação e escala por hardware

Teste separado com arquivo H.264 640×360 real gerado: -hwaccel vaapi -hwaccel_output_format vaapi + scale_vaapi para 320×180 + h264_vaapi passou. O teste adicional do provider completo com áudio sintético confirmou decode/scale/encode e saída H.264 válida. O caminho otimizado só é selecionado quando não há efeitos de vídeo em CPU, mudança de aspecto, rotação, velocidade ou música; demais timelines mantêm filtros em CPU e uma transferência nv12/hwupload para encode.

## Falha inicial e correção

A primeira imagem com i965-va-driver (variante dfsg) inicializou VAAPI e listou encoders, mas abortou no encode com assert mfc_context. A variante oficial i965-va-driver-shaders 2.4.1-2build1 resolveu no container. O driver do host permaneceu inalterado. Não se concluiu suporte a partir de vainfo ou lista de encoders. Fonte de pacote: https://packages.ubuntu.com/en/resolute/i965-va-driver-shaders.

FFmpeg 8 também rejeitou flags globais de cor após um grafo totalmente VAAPI. O caminho simples usa out_color_* do scale_vaapi; o teste real passou após a correção. Fallback não foi usado para esconder o erro de filtros.

## Reel completo de demonstração

O grafo de cinco clipes com corte, quatro crossfades, cor e texto levou **82,372 s** para renderizar 30 s (aproximadamente **10,93 FPS**, **0,364×**), com **encode Intel**. Decodificação e efeitos deste grafo complexo são em CPU; o número não é comparável ao encode sintético sem efeitos. O fluxo completo inclui downloads, inspeções, análises, verificação por releitura e limpeza. Testes deliberados de cancelamento, restart e colisão de upload alteraram o tempo total do experimento; não são uma medição de latência normal de produção.

O arquivo observado tem 30.337.671 bytes, 1080×1920, 30 FPS, H.264 High/yuv420p, AAC estéreo 48 kHz e duração 30,000 s; moov precede mdat (fast start). A matriz de cor é BT.709; neste encode i965, FFprobe não expôs primárias/transferência explícitas. O pipeline padrão é SDR 8 bit; entradas HDR identificadas são recusadas em vez de prometer tonemapping.

## Recursos e impacto

Utilização percentual e memória da GPU: indisponíveis na execução sem privilégios; não foram inventados valores. As amostras do worker e a preservação dos 100 containers anteriores são consolidadas no relatório da fase e em tests/phase1-service-monitor.jsonl. Não foram medidos endpoints individuais dos 100 serviços nem qualidade perceptual de gravações reais.

Evidências: tests/phase1-hardware-benchmark.json, phase1-initial-driver-failure.json, phase1-provider-hardware.json e phase1-reel-validation.json.
