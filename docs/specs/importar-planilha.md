# Importar planilha no Financeiro

## Problema
Serviços prestados (feitos ou combinados) e ainda não lançados ficam numa planilha à parte, por exemplo
`wooday_botanica_servicos_pendentes.csv`. O Financeiro só **baixa** planilha. Lançar linha por linha à mão
é lento e dá erro.

## Solução (mínima)
- Botão **Subir planilha** no topo do Financeiro, ao lado de "Planilha (CSV)". Aceita `.csv` (vírgula,
  ponto e vírgula ou tab; com ou sem BOM) e `.xlsx` (primeira aba, sem dependência: o zip é lido com
  `DecompressionStream`).
- As colunas são reconhecidas pelo nome do cabeçalho, sem acento e sem diferença de maiúscula:
  - **Cliente** (cliente, empresa, marca)
  - **Serviço** (serviço, item, produto, descrição se não houver serviço): vira a descrição do lançamento
  - **Descrição** e **Observações**: vão para a observação do lançamento
  - **Quantidade**, **Valor unitário**, **Valor total** (valor, total, preço). Se faltar o total, ele é
    quantidade × unitário.
  - **Status** (status, situação, pagamento, pago): "pago", "recebido", "quitado", "sim" e "ok" marcam
    como **Recebido**. Qualquer outro valor, ou vazio, fica **A receber**.
  - **Data** (data, vencimento, prazo): dd/mm/aaaa ou aaaa-mm-dd. Se faltar, vale a data escolhida na
    prévia (padrão: hoje).
- Toda linha vira uma **entrada** da frente **Empresa**. A categoria é escolhida na prévia (padrão:
  "Serviço de design").
- **Prévia antes de gravar.** Mostra cada linha (serviço, cliente, valor, situação) com caixa para
  desmarcar, o total e quantas linhas foram ignoradas (sem valor). Para cada nome de cliente da planilha:
  se ele já existe (nome ou empresa, sem acento e sem diferença de maiúscula), é ligado a esse cliente.
  Se não existe, a prévia oferece **Criar cliente novo** (padrão) ou escolher um cliente que já existe.
- **Sem duplicar:** uma linha cujo cliente, descrição e valor já existem numa entrada do Financeiro vem
  desmarcada e com o aviso "já lançado".
- Ao confirmar: cria os clientes novos (status "ativo"), grava os lançamentos e mostra quantos entraram.
  O mês da tela vai para o mês dos lançamentos.
- O leitor da planilha fica em `public/planilha.js`, que também roda no Node para os testes.

## Fora do escopo
Mapear colunas à mão, várias abas de um .xlsx, saídas (despesas), parcelas e repetição mensal na
importação, .xls antigo e .numbers (exporte como CSV ou Excel).
