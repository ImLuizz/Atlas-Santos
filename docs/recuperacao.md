# Recuperação do Atlas Santos

O agendamento do banco e a cópia de fotos são independentes. Ambos precisam de autorização de custo antes da ativação. O código vem com a cópia de fotos desligada.

## Ativação futura

1. No Railway, abra o serviço PostgreSQL do ambiente correto. Em **Backups**, selecione a [agenda diária do volume](https://docs.railway.com/volumes/backups). Confirme o primeiro backup concluído e registre o horário. O volume não contém as fotos.
2. Crie um bucket privado separado, com chaves próprias. Configure no worker `BACKUP_ENDPOINT_URL` (HTTPS), `BACKUP_REGION`, `BACKUP_BUCKET_NAME`, `BACKUP_ACCESS_KEY_ID` e `BACKUP_SECRET_ACCESS_KEY`. Guarde os valores no gerenciador de variáveis do serviço. Use credenciais somente de leitura para recuperação.
3. Defina `PHOTO_BACKUP_ENABLED=true` no worker. Ele verifica a agenda a cada hora, copia os novos originais e prévias, confere o conteúdo e registra a conclusão em `audit_logs`. Aguarda pelo menos 24 horas entre rodadas bem-sucedidas. Uma falha permite nova tentativa na próxima hora.
4. Verifique o registro `photo_backup_complete` e o horário da última conclusão. Não considere o acervo protegido até testar a recuperação.

O espelho mantém uma cópia dos arquivos ativos, sem histórico de versões. Na próxima sincronização, o worker remove as cópias das fotos rejeitadas, retiradas ou excluídas e registra a retirada. Preserve os registros de remoção no banco. O espelho não substitui a cópia do PostgreSQL.

## Ensaio de recuperação

1. Isole um ambiente sem tráfego de usuários, sem worker e sem integrações externas de IA ou rotas. Recupere o banco em uma instância separada. Confira o destino antes de iniciar qualquer restauração. Nunca use a opção de substituir o volume de produção em um ensaio.
2. Mantenha `PHOTO_BACKUP_ENABLED=false`. Aponte `DATABASE_URL` para o banco isolado, defina `ENVIRONMENT=staging` e forneça acesso de leitura ao bucket de cópias. Em `backend`, execute `python -m app.integrations.storage.backup --restore-into /diretorio-privado/ensaio-novo` com um caminho novo, fora do repositório.
3. O comando confere os resumos SHA-256 dos dois arquivos, autor, equipe, estado de publicação e consentimento. Só grava arquivos em disco. Nenhum registro do banco é alterado. Uma divergência interrompe o ensaio. Mantenha eventuais resultados parciais isolados.
4. Compare o período entre as duas cópias com as últimas retiradas e mudanças de autorização. Bloqueie registros duvidosos. Confira manualmente uma foto por equipe e uma retirada na galeria, no mapa e nas exportações. Recalcule rotas afetadas antes de reabrir o serviço. Registre o tempo de recuperação, as lacunas e o responsável pela validação.
5. Descarte as cópias temporárias de acordo com a política do campus. Qualquer troca do ambiente de produção exige decisão separada.

Para simular o fluxo sem serviços pagos ou dados reais, rode `pytest tests/integration/test_backup.py` em `backend`.
