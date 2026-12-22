# Navegação por mês, com meses futuros

**Por quê:** o app só mostrava histórico. Com lançamentos recorrentes, dá para ver também como os próximos meses vão ficar.

## O que muda

- **Carteira:** a barra de meses (`‹ Nov (Dez) Jan ›`) substitui o menu de períodos. O mês escolhido fica no centro; as setas mostram 3 meses para trás ou para frente sem mudar a seleção. A comparação é sempre com o mês anterior.
- **Movimentações:** a mesma barra, acima do menu de períodos, dos tipos e da busca, que continuam. Vale um período por vez: mês ou menu.
- **Mês atual e passados:** só o que foi lançado, sem previsão.
- **Meses futuros:** o que já foi lançado com data futura + recorrências ativas, sempre com o texto "previsto".
- **Itens previstos:** etiqueta "Prevista"; tocar abre a recorrência. Não dá para editar ou excluir só um mês.

Não mudam: Dashboard, Orçamentos, Relatórios e o banco de dados.

## Abordagens

1. **Calcular os previstos no aparelho (escolhida).** Nada é gravado; mudar ou pausar uma recorrência reflete na hora.
2. **Gravar os meses futuros no banco.** Permitiria editar um mês isolado, mas cada mudança na recorrência exigiria corrigir lançamentos já criados.
