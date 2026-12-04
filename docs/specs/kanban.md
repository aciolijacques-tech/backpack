# Kanban

## Problema
O planejamento (ex.: linha editorial da Wooday Botânica, 40 reels) entra como itens com data e etiqueta,
mas não há um lugar para ver o que falta fazer, o que está em produção e o que já foi aprovado.

## Solução (mínima)
- O status do item passa a ser as 4 colunas do Kanban:
  `ver` = **Conteúdo** (planejado, falta fazer), `andamento` = **Fazendo**, `feito` = **Feito**,
  `aprovado` = **Aprovado**, `entregue` = **Entregue** (finalizado; novos). Os ids antigos continuam, só mudam os nomes; nada migra.
- Tela nova **Kanban** no menu (atalho no menu lateral): as 4 colunas, cartões arrastáveis entre elas.
- Filtros: etiqueta e cliente (ficam lembrados em `config.kanbanTag` / `config.kanbanCli`).
  Ao arrastar um cartão perto da borda direita ou esquerda, o quadro rola sozinho para o lado.
  Assim "#wooday" mostra só a linha editorial. Ordem dos cartões: pela data.
- Todo item novo nasce em Conteúdo, então qualquer planejamento gerado cai direto na primeira coluna.
- O quadro da Biblioteca (colunas por status) usa as mesmas 4 colunas.

## Fora do escopo
Colunas configuráveis, limite por coluna, responsáveis.
