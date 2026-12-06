# Travel Mode

Travel Mode começa desabilitado. Configure projeto, fuso, pastas, cadência de ingestão, frequência editorial, horário, atraso mínimo, privacidade e limites conservadores. O runtime usa NAS, MEGA e provider externo autorizado; nenhuma função obrigatória depende do computador pessoal ligado.

A chegada ao MEGA passa por polling, estabilidade, catálogo, análise, curadoria, renderização e revisão. Uploads incompletos, sobrecarga, falta de espaço, orçamento e falhas externas podem suspender trabalho. Duplicatas não devem gerar nova publicação. Um arquivo estável não significa que a qualidade e os dados pessoais foram aprovados.

Use modo supervisionado na preparação da viagem. Publicação autônoma só pode ser habilitada por operador com autorização explícita de conta, projeto, período, tipos, frequência, horários, orçamento e privacidade. Nenhum agente pode fornecer essa autorização. Revalide os limites na execução e ao expirar a autorização.

Notificações internas informam ações necessárias. Não há autorização para enviar email/STT Mail nesta entrega. Faça o ensaio de câmera, backup/restauração e 24h antes de maio de 2027; veja `ITALIA-2027-CHECKLIST.md`. O relatório final é a fonte de evidência real; esta descrição do fluxo não significa que todos os provedores externos foram validados.

## Ativação efetiva

A configuração global inicia `MANUAL` e `enabled:false`; cada projeto inicia `travel.enabled:false`. O worker só faz polling automático fora de MANUAL com automação global habilitada. O recap diário consulta fontes READY ainda não utilizadas, marca o dia no fuso do projeto e evita criar outro recap com a mesma chave diária. Assisted pode parar no plano; Supervised prepara para revisão humana.

Criar uma autorização autônoma registra apenas o grant; não altera o Kill Switch nem habilita publicação da conta. A ativação exige uma segunda confirmação explícita com grant vigente. A autorização limita conta/projeto, período de no máximo 90 dias, tipos, frequência diária/semanal, orçamento, horas/fuso, atraso mínimo de 12h e bloqueio sensível. Expiração sem grants vigentes retorna o modo a SUPERVISED. Nada disso foi habilitado pelo usuário nesta entrega.
