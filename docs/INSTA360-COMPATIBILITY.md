# Insta360 GO 3S — compatibilidade e limites

Não foram testadas gravações reais da GO 3S. Fixtures sintéticas e benchmarks de encode validam o motor e o NAS; não comprovam compatibilidade completa da câmera, firmware, modo, estabilização, cor ou metadados.

## MP4 não identifica o processamento necessário

A documentação oficial informa MP4 para todos os modos de vídeo da série GO e LRV adicional em Video/FreeFrame/Loop para preview. LRV não deve ser tratado como original de qualidade. Portanto, extensão MP4 por si só não prova que FlowState, Horizon Lock ou reenquadramento já foram aplicados. [Insta360: formatos da série GO](https://onlinemanual.insta360.com/go3s/en-us/operating_tutorials/storage/file-format).

No modo Video convencional ou em MP4 já exportado pelo app/Studio, o motor pode inspecionar, decodificar e editar o arquivo convencional. Isso depende do codec efetivo e de uma decodificação íntegra; não adiciona recursos proprietários ausentes. FreeFrame (`PROxxx.mp4`) exige exportação pelo app Insta360 ou Studio para aplicar FlowState. O motor não interpreta dados de giroscópio nem replica esse algoritmo. [Insta360: modos de captura](https://onlinemanual.insta360.com/go3s/en-us/faq/feature/shootingmode).

Para FreeFrame e efeitos de estabilização/reorientação desejados, exporte previamente no software oficial, confira visualmente o resultado, e somente então envie o MP4 final para library/inbox. A referência oficial distingue estabilização e ajustes disponíveis por modo. Não confunda crop/rotação/escala FFmpeg com FlowState, Horizon Lock ou reenquadramento proprietário. [Insta360: FOV, estabilização e giroscópio](https://onlinemanual.insta360.com/go3s/en-us/faq/feature/stabilization).

| Entrada | Tratamento pelo motor | Situação |
|---|---|---|
| MP4 convencional/exportado H.264 | Probe + decodificação integral antes de editar | Suporte de código; câmera real pendente |
| MP4 HEVC exportado | Mesmo fluxo, decode CPU e saída H.264 | Suporte de código; perfil/bit depth real pendente |
| FreeFrame MP4 bruto | Pode ser decodificável, sem efeitos proprietários | Exportação oficial prévia necessária para esses efeitos |
| LRV | Preview de baixa resolução | Não usar como original de entrega |
| Vertical/horizontal/rotação | FFmpeg autorotate e normalização de geometria | Validar com metadados reais |
| 4K/diferentes FPS | Fontes são normalizadas ao output da timeline | Custo maior; teste real pendente |
| Sem áudio | Timeline gera silêncio estéreo quando não há faixa | Ferramentas de mix exigem áudio em ambas as entradas |
| HDR/10 bit | Sem tonemapping explícito implementado | Exportar SDR e verificar cores |
| DNG/PureShot | Sem pipeline RAW proprietário | Exportar JPEG oficialmente antes |

A especificação oficial lista Video 4K 3840×2160 a 24/25/30 fps e FreeFrame 3840×2880 a 24/25/30 fps. O motor não deve supor que todo arquivo da câmera seja 16:9 nem interpretar o teste sintético 1080p60 como modo 4K60 da GO 3S. [Insta360: especificações GO 3S](https://www.insta360.com/specs/go3s).

O fluxo fotográfico gera JPEG sRGB e remove metadados na saída, mas não implementa PureShot. A exportação oficial aplica PureShot ao JPEG quando necessário; preserve o original fora do cache. [Insta360: formatos e PureShot](https://onlinemanual.insta360.com/go3s/en-us/operating_tutorials/storage/file-format).

## Validação futura com câmera

Com arquivos explicitamente autorizados, registre modelo/firmware, modo e se houve exportação oficial. Teste horizontal/vertical, rotação, 4K, FPS disponíveis, áudio ausente e codecs efetivamente encontrados; compare orientação/cor/enquadramento e estabilização com a reprodução oficial. Confira Reel final com imagem e som, manifests e hashes remotos. Registre qualquer modo não suportado; nunca deduza suporte de um arquivo apenas pela extensão ou pela lista de encoders.

Fontes oficiais consultadas em 2026-12-05. Esta página descreve limites de integração e não substitui o relatório de testes.
