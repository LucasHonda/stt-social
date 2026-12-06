# Perfil editorial

Cada projeto tem perfil editável no PostgreSQL: idioma, tom, temas, estilo visual, duração preferida, ritmo e preferências de legendas/áudio. O perfil inicial de viagem é um ponto de partida, não uma regra imutável. Use preferências curtas e concretas: por exemplo, legenda natural em português, poucas transições e nenhum local presumido.

O perfil orienta planejamento, seleção e geração. Não substitui o Policy Engine e não concede permissão de publicação, despesa, uso musical ou exposição de localização. Duração e enquadramento precisam respeitar o contrato do motor. Revise o primeiro Reel e Photo Dump de cada projeto antes de ampliar automação.

Salve preferências duráveis com escopo confirmado; pedidos como “encurte este vídeo” pertencem inicialmente ao conteúdo. Consulte o histórico de versões para comparar mudanças.

## Projeto e versão

O ID do projeto é um slug textual; IDs de mídia e execução são UUIDs. Projetos podem ser ACTIVE, ARCHIVED ou RETROSPECTIVE. O perfil pertence ao projeto e integra o contexto editorial com memória e mídias reais. As pastas aceitas ficam sob `inbox/`, `library/` ou `assets/`. Criar projeto força Travel desabilitado mesmo se a entrada tentar habilitá-lo.
