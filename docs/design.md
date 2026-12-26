# Guia visual do SINTRAVC

Este é o guia de aparência do site público e do painel. Leia antes de criar ou mudar uma tela. Ele nasceu do passe de design da issue #75 (E63) e descreve a direção escolhida pela diretoria do sindicato e o que já existe no resto do site.

Este guia **não repete valores**. Cores, fontes e tamanhos de tela ficam num lugar só, e aqui só se aponta para eles.

## Princípios

O site é para o trabalhador rodoviário de Vitória da Conquista, que muitas vezes abre o celular no intervalo, com pressa e com sol na tela.

1. **Simples.** Uma ideia por bloco. Se precisar explicar como usa, está complicado.
2. **Intuitivo.** O botão diz o que faz (“Filiar-se pelo WhatsApp”, “Ler notícia”, “Publicar alterações”), e a mesma ação tem o mesmo nome em todo lugar.
3. **Moderno sem modismo.** Formas arredondadas, espaço para respirar, letra condensada forte nos títulos. Nada de efeito que só enfeita.
4. **Acolhedor.** O topo é claro e calmo, sem faixas pesadas empilhadas. O marinho e o amarelo do sindicato aparecem onde chamam a atenção, não em tudo.
5. **Legível sempre.** Contraste AA nos dois temas (RNF09), toque de pelo menos o mínimo do `RESPONSIVO`, foco visível no teclado e respeito ao “reduzir movimento”.

## Cores e tokens

- **Onde ficam:** `src/app/globals.css`. Os tokens vêm do Figma (coleção “SINTRAVC 2.0”), em dois modos, `:root` (claro) e `.dark` (escuro). Para mudar uma cor, mude ali e no Figma.
- **Use sempre o token, nunca o hexadecimal:** `fundo-*`, `texto-*`, `borda-*`, `destaque-*`, `etiqueta-*`, `status-*` e `sobre-escuro-*` (para texto e controles sobre fundo marinho, iguais nos dois temas).
- **Papéis:**
  - **Marinho** (`fundo-marinho`, `fundo-marinho-profundo`): blocos de destaque (o carrossel da Home, o rodapé, o Filie-se). Nos dois temas.
  - **Amarelo** (`destaque-amarelo`, com texto `destaque-amarelo-texto`): a ação principal (“Filiar-se”, “Ler notícia”) e a faixa de comunicado. Um amarelo por área da tela, no máximo dois.
  - **Azul** (`destaque-azul`, `destaque-azul-suave`): links, o item atual do menu (pílula) e as seleções no painel.
  - **Vermelho** (`destaque-vermelho`): só perigo (excluir, tirar do ar).
- **Tema escuro:** toda tela nova é conferida nos dois temas. Só as cores mudam, nunca a estrutura (E83): borda de um tema só fica transparente no outro. Fundo branco esquecido e logo que some no escuro são defeito.

## Tipografia

- **Famílias:** Barlow (texto) e Barlow Condensed (títulos), carregadas em `src/app/layout.tsx`.
- **Estilos:** os utilitários `texto-*` de `globals.css` (`texto-display`, `texto-titulo-secao`, `texto-titulo-card`, `texto-corpo`, `texto-pequeno`, `texto-navegacao`, `texto-botao`, `texto-eyebrow`, `texto-etiqueta`…). Use um deles antes de criar tamanho novo.
- **Títulos do carrossel (E63):** `texto-manchete-mobile` e, do `lg` em diante, `texto-manchete`, em caixa normal.
- **Selos (E79):** selos em caixa normal, numa linha, siglas em maiúsculas (“Esportes”, “Novo”, “Faltam 2 dias”, “Edital de convocação”, “ACT”). Use `texto-selo`, que já não quebra a linha. A caixa alta (`texto-etiqueta`) fica para rótulos curtos que não são selos: cabeçalho de tabela, título de grupo do menu, “Comunicado” da faixa. O selo de desconto do parceiro continua com `texto-rotulo`, maior (E64).
- **Linhas:** até cerca de 70 caracteres no texto corrido. A frase da Chamada tem limite no Parametro (`home.chamada_frase_maximo`) justamente para caber grande.

## Espaço, raios e sombras

- **Largura:** o utilitário `conteudo-site` dá a largura do conteúdo e as margens do celular e do tablet. Não crie outra.
- **Espaçamento:** a escala do Tailwind. Blocos do site respiram mais no computador (`lg:py-*`) do que no celular.
- **Raios:** campos e controles pequenos usam os raios do tema (`rounded-md`, `rounded-lg`); botões são pílula (`rounded-full`); cartões do site ficam entre 14 e 24 px, e o maior raio vai para o maior bloco. Cartão dentro de cartão tem raio menor que o de fora.
- **Sombras:** poucas. O cabeçalho ganha sombra só depois de rolar; menus e diálogos têm sombra para sair do fundo. Cartão parado na página usa só borda (`borda-padrao`). A sombra do cartão aparece só com o mouse em cima, e só no cartão que é um link (E83).

## Tamanhos de tela

Os tamanhos ficam só no objeto `RESPONSIVO` do `playwright.config.ts`. No celular e no tablet em pé, a tela segue o frame mobile do Figma (E49) ou, sem ele, o padrão mobile do E50. Para conferir, use a skill `conferir-responsivo`. A varredura do fim do bloco do site roda também a skill `web-design-guidelines`.

## Imagens

- **Só pela Mídia**, nunca no repositório (o repositório é público). Exemplos e testes usam imagens geradas no código.
- **Foto com pessoa só com autorização** (D12).
- **Texto alternativo sempre**: descreve o que a foto mostra, para quem não vê.
- **Tom:** fotos reais do dia a dia da categoria (ônibus, garagem, sede, assembleia), com luz natural. Evite banco de imagens genérico e montagem com texto dentro da foto: o texto vai na página, por cima, com contraste.
- **Corte:** o CSS corta (`object-cover`). Para o carrossel, prefira fotos horizontais com um lado mais calmo, onde fica o texto. O peso das imagens é a issue #77.

## Padrões de componentes

### Topo (E63)

- **Cabeçalho:** logo, menu, alternador de tema e “Filiar-se”. Sem busca e sem telefone. Preso no alto; sem borda no topo da página, com borda e sombra leve depois de rolar (`cabecalho-fixo.tsx`).
- **Menu:** o item atual fica numa pílula azul-clara; os outros ganham um fundo leve com o mouse. Submenus abrem com o mouse em cima, no clique, no toque e no teclado. Com o mouse, o clique só abre (o mouse em cima já abriu); no toque e no teclado, abre e fecha.
- **Celular:** logo, tema e o botão do menu. O menu em tela cheia tem as seções, o “Filiar-se pelo WhatsApp”, o telefone e o horário.
- **Faixa de comunicado:** amarela de ponta a ponta, logo abaixo do cabeçalho, com as regras do E58.

### Carrossel da Home (E62, E63)

- A foto ocupa a seção marinha de ponta a ponta. O texto fica sobre um degradê marinho forte do lado dele (embaixo no celular, à esquerda no computador). É isso que garante o contraste com qualquer foto.
- Tipos: notícia (com capa), episódio, programa e Chamada (foto, frase, texto de apoio e botão para um destino fechado).
- Altura da tela: do fim do topo até quase o fim da janela, com uma sobra pequena para o começo da próxima seção aparecer, e com mínimo e máximo.
- Controles: Anterior, Próximo e os traços (um por slide; o atual mais longo e amarelo; tocar leva ao slide), deslize e ←/→. Sem botão Pausar: a troca pausa com o mouse em cima, o dedo pressionado ou o foco do teclado dentro, volta depois das setas, dos traços e do deslize (o relógio recomeça do zero), para de vez quando a pessoa usa o teclado e não acontece com “reduzir movimento” (E80).

### Cartões

- Fundo `fundo-superficie`, borda `borda-padrao`, raio de cartão e padding generoso. Selo de categoria com as cores de `selo-categoria.tsx`; sobre fundo marinho, o selo ganha um contorno claro.

### Botões

- `src/components/ui/button.tsx`: `primario` (amarelo, a ação principal), `secundario` (contorno), `perigo` (vermelho). Um primário por bloco.
- Sobre fundo marinho, o secundário usa os tokens `sobre-escuro-*`.
- Botão que abre fora do site (WhatsApp) mostra o ícone e abre em outra aba.

### Filtros de lista (E84, E85, E86, E97)

- Filtro é seletor, nunca chip nem pílula. No painel, `FiltroSelect` (`components/painel/filtros.tsx`): rótulo à vista (“Mostrar:”, “Categoria:”), 44 px, contagem em cada opção quando ela existe, e o endereço muda sozinho, sem rolar a página.
- Pelo teclado, a lista troca uma vez, meio segundo depois da última tecla, ou na hora com Enter, Tab ou ao sair do campo. O foco fica no seletor e a opção nova aparece na hora (E97). Todo seletor que troca a lista usa `useSeletorNoEndereco` (`components/use-seletor.ts`); nunca um `onChange` que navega direto.
- O seletor que escolhe o que a lista mostra fica à vista também no celular, na largura toda; os outros filtros vão para a folha de filtros (E50). Abas ficam só para seções (Agendamentos, Configurações) e para trocar o modo de ver.

### Estados (E23)

- **Formulários:** o Alerta 2.0 (`alerta.tsx`) no topo do formulário e a mensagem embaixo do campo, ligada por `aria-describedby`.
- **Vazio:** ícone, uma frase e uma ação.
- **Carregando:** Skeleton (`skeleton.tsx`).
- **Confirmação:** AlertDialog (`alert-dialog.tsx`).
- **Avisos rápidos:** Sonner (`sonner.tsx`).

## Movimento (E83)

O movimento é curto e discreto, e responde a um gesto. Serve para mostrar que o toque pegou, de onde uma coisa veio e o que mudou. Os tempos e as curvas são tokens do `globals.css`: não repita números na tela.

- **Tempos:** `--tempo-saida-menu` (menu saindo), `--tempo-toque` (apertar), `--tempo-rapido` (cor, menu), `--tempo-medio` (janela do meio, conteúdo que abre), `--tempo-painel` (painel lateral, botão que levanta, aviso de cookies), `--tempo-cartao` (cartão) e `--tempo-tema`. A saída é mais curta que a entrada.
- **Curvas:** `--curva-saida` (entrar e sair), `--curva-mover` (o que desliza de um lugar para outro), `--curva-gaveta` (painel lateral) e `--curva-macia` (cartão e botão com o mouse em cima).
- **Hover, foco e desativado:** todo `a`, `button`, `summary` e `select` já muda suave, por uma regra de base. O anel de foco aparece na hora.
- **Apertar:** botão `rounded-full` encolhe de leve sozinho. Botão de outro formato usa `ao-apertar`, como os quadrados de 36 px do painel. Botão que abre menu, interruptor e alça de arrastar não encolhem.
- **Cartão e linha clicáveis do painel:** só a cor e a borda mudam, nos 150 ms da regra de base, sem subir e sem sombra (#127). Cartão com borda: `clicavel-cartao` (a borda escurece e o fundo fica cinza). Linha sem borda: `clicavel-linha` (só o fundo). Item colorido (calendário): `clicavel-cor` com `border-transparent` parado, e o padding 1 px menor para não mudar de tamanho. O selecionado mantém a borda e usa `clicavel-linha`. O que não se clica não muda com o mouse.
- **Cartão que é um link inteiro, só no site:** `area-do-cartao` em volta e `cartao-interativo` no cartão (o `movimento-site` já está no `<main>` da moldura e nas prévias). As partes que respondem junto levam `mov-icone`, `mov-seta`, `mov-foto` e `mov-titulo`; a linha de lista leva `mov-linha`, e o texto que anda, `mov-texto`. Sobre o fundo marinho, o cartão leva `sombra-marinha` e o título fica sem `mov-titulo` (só o sublinhado). Uma ação por cima do cartão (um link de dentro) leva `acao-no-cartao`, para apertá-la não encolher o cartão. Cartão que não se clica não muda com o mouse: só o botão ou o link de dentro responde. A exceção é o cartão do episódio, cuja capa inteira toca: ele levanta, e a capa (`mov-foto`) e o botão de tocar (`mov-icone`) respondem junto.
- **Botão que levanta, só no site:** `botao-que-levanta`, e `mov-anda` na seta de dentro (`mov-anda-volta` na seta para trás, `mov-anda-diagonal` na seta de abrir em outra aba). Ser pílula não basta. Paginação, chips, limpar e fechar não levantam.
- **Janelas:** `JANELA_ESMAECE`, `JANELA_CENTRAL` e `JANELA_LATERAL` (`ui/janela.ts`), já no `Dialog` e no `AlertDialog`. O painel lateral feito à mão (Radix direto) usa `JANELA_LATERAL` e mantém o `zoom-*-100`. A busca do Ctrl K abre na hora. Os menus suspensos já abrem a partir do botão.
- **Janela que fecha não troca o conteúdo durante a saída:** o que precisa voltar ao começo volta ao abrir, e não ao fechar. Formulário que reabre em branco usa uma `key` fixa: o corpo sai da tela inteiro ao fechar.
- **Escolha entre opções (`aria-pressed`) no painel:** `MarcadorQueDesliza` (abas do sino, Computador e Celular da prévia). A primeira posição aparece sem animar.
- **Controles:** a marca da caixa de seleção e da opção, o `Alerta` e as seções do editor no celular esmaecem ao aparecer. O interruptor é um só, `Interruptor` do painel. Barra de progresso anda com `scaleX`, não com a largura.
- **Rolar até o erro:** `scrollIntoView({ behavior: rolagemSuave() })` (`movimento.ts`): suave, ou na hora com “reduzir movimento”.
- **Conteúdo que abre no lugar:** `detalhe-suave` no `<details>`, ou `abre-suave` com `fechado` no bloco que some. Sem suporte do navegador, abre na hora.
- **Espera:** `carregando` no `Button`, `AoCarregarLink` dentro do link e `AoCarregarFormulario` dentro do formulário. Só com a espera de verdade, nunca com progresso inventado. Todo botão com rótulo de espera (“Salvando…”, “Aguarde…”) liga o `carregando` com o mesmo estado, e um teste do `button.test.ts` confere. Com vários botões juntos, só o clicado gira; Cancelar nunca. Sem conexão, o botão volta ao normal: `.catch(() => SEM_CONEXAO)` na ação, ou `comConexao` no `useActionState` (#126). O atraso de 100 ms antes de mostrar a espera é `--atraso-espera`. O menu que cobre a tela só fecha quando a página nova chega, para o sinal aparecer (E88).
- **Tema:** quem troca o tema chama `trocarTema` (`movimento.ts`). Não ponha transição de cor em todos os elementos.
- **“Reduzir movimento”:** uma regra central deixa só o esmaecer em tudo que abre e fecha. Na tela, `motion-reduce:animate-none` não vence o `animate-in` com `data-[state=open]`: não conte com ele.
- **Não usamos:** biblioteca de animação, transição entre páginas inteiras, elementos que surgem ao rolar e listas em cascata. A exceção é o texto do slide do carrossel, que sobe em sequência na troca (E83).

## O que evitar

- Faixas de cores diferentes empilhadas no topo (era o incômodo da #75).
- Texto sobre foto sem degradê ou fundo que garanta contraste.
- Hexadecimal solto no código, tamanho de tela repetido fora do `RESPONSIVO`, fonte nova.
- Caixa alta em frase longa, amarelo em todo lugar, sombra em todo cartão.
- Movimento que não responde a um gesto da pessoa, a não ser a troca do carrossel e da faixa de comunicado, que param com o mouse, o foco e o gesto da pessoa, e a entrada do aviso de cookies (E83). Todos respeitam o “reduzir movimento”.
- Conteúdo inventado: textos institucionais e jurídicos vêm do sindicato (veja o `CLAUDE.md`).
