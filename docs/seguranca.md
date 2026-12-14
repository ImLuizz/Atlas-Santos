# Segurança do Atlas Santos

## Credenciais no Git

O workflow **Detecção de credenciais** executa o Gitleaks em cada push e pull
request e às segundas-feiras. A verificação inclui o histórico disponível no
checkout. Os valores são ocultados. Um aviso pode chegar depois do deploy
automático. Revogue de imediato a credencial exposta, substitua-a nos serviços,
verifique o uso desde a exposição e avise a coordenação. Apagar a linha do Git
não revoga a chave. Nunca coloque valores reais em arquivos de exemplo.

## Calendário de rotação

A pessoa responsável pela infraestrutura confere os provedores e troca as
credenciais em até 90 dias, na saída de pessoas com acesso ou imediatamente
em caso de suspeita de exposição. Use um segredo diferente por ambiente.
Registre a data real de cada troca em UTC na variável de repositório
`ATLAS_ROTATIONS` em **Settings → Secrets and variables → Actions → Variables**.
O valor deve ser um objeto JSON com datas no formato `AAAA-MM-DD` para os
seis nomes da tabela. Não inclua chaves, usuários ou endereços.

| Nome | Onde trocar e conferir |
| --- | --- |
| gateway | Railway e Vercel, conforme a sequência abaixo |
| gemini | Chave da API no Railway. Verifique uma geração autorizada. |
| mapbox_web | Token público restrito aos domínios do Atlas. Refazer o build na Vercel e abrir o mapa. |
| mapbox_worker | Token do worker. Verifique o processamento de um trajeto. |
| storage | Credencial do bucket privado. Confira leitura e envio em ambiente controlado. |
| postgres | Acesso ao banco usado pela API e pelo worker. Verifique a saúde e a fila após a mudança. |

O workflow **Revisão de chaves do Atlas** roda às segundas-feiras e sob
demanda. Avisa com 14 dias de antecedência e falha se faltar uma data, se
ela estiver no futuro ou se o prazo tiver vencido. Confirme no provedor a
data de emissão inicial. Se for desconhecida, faça a troca antes de registrar.
O workflow não recebe credenciais nem altera os provedores. Mantenha as
notificações de falhas do GitHub Actions habilitadas para os responsáveis.

## Troca programada da chave interna

1. Gere uma chave aleatória com pelo menos 32 bytes de entropia e guarde-a
   no gerenciador de segredos. Em caso de exposição, revogue a antiga sem
   período de sobreposição.
2. Em uma única implantação da API no Railway, configure a nova
   `ATLAS_GATEWAY_KEY`, a antiga em `ATLAS_GATEWAY_PREVIOUS_KEY` e o fim da
   transição em `ATLAS_GATEWAY_PREVIOUS_UNTIL` no formato ISO 8601 com fuso
   explícito. Use 30 minutos. O máximo permitido é uma hora.
3. Aguarde a API ficar saudável. Atualize `ATLAS_GATEWAY_KEY` na Vercel,
   publique novamente e confira `/api/v1/health`, login e envio de uma foto.
   Só a chave atual emite autorizações novas. Os bilhetes já emitidos
   continuam de uso único por até 90 segundos dentro da transição.
4. Remova as duas variáveis temporárias após a troca e registre a data.
   Se a publicação falhar, corrija a Vercel antes do fim do prazo. Só
   restaure a chave antiga em ambos os serviços se ela continuar confiável.

## Alertas de atividade suspeita

Em produção e homologação, cada processo da API observa uma janela móvel
de um minuto. O Atlas registra um alerta com 12 logins recusados (401),
20 acessos negados (403) ou 10 respostas por excesso de solicitações (429).
Uma sessão expirada em outra rota não conta como erro de login. A contagem
é por processo, não por pessoa. Uma turma inteira pode atingir o limite.
O alerta por si só não bloqueia contas.

Há um intervalo de 15 minutos por categoria entre avisos. O registro
`security_alert` guarda a categoria, o limite e o horário na auditoria.
O log do Railway também recebe um aviso. O monitor do GitHub Actions
consulta o estado geral a cada 15 minutos. Por uma hora o estado indica
degradação sem revelar a causa ao público.

Ao receber uma falha, consulte `/api/v1/health/security` em uma sessão de
administração. O HTTP 503 com alertas inclui apenas categorias e horários.
Confira também fila, consumo e backup. Compare o horário com as atividades
da turma antes de intervir. Em caso de abuso, restrinja o acesso afetado
e revise as credenciais. Confirme a normalização no monitor. A persistência
permite consultar o alerta após reiniciar a API, mas não recupera contagens
abaixo do limite ou requisições barradas antes do Railway.
