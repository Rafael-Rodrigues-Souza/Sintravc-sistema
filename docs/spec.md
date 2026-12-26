# Especificação — SINTRAVC 2.0

**Versão 1.0 · 05/11/2026 · Responsável: Rafael Rodrigues Souza**

## Fontes e prioridade

1. Este spec consolida:
   - os docs v1.1 (`requisitos.md` com RF e RNF, `regras-de-negocio.md` com RN, `historias-de-usuario.md` e `criterios-de-aceitacao.md`);
   - a análise do Figma (`analise-figma.md`);
   - as decisões da entrevista (`decisoes.md`, E01–E31);
   - as correções de tela (`correcoes-figma.md`).
2. **Em caso de conflito, a ordem é: este spec → `decisoes.md` → docs v1.1 → Figma.**
3. Os IDs (RF, RN, US, CA, E, C, N, D) são os mesmos em todos os arquivos.

Stack: `stack.md`, sem mudanças. Hospedagem detalhada no E26.

---

## 1. Escopo por fase

| Fase | Entra | Não entra |
|---|---|---|
| **1** | <ul><li>Site público completo, sem “Entrar” no cabeçalho (E01).</li><li>Painel:<ul><li>acesso da equipe: convite, duas etapas, recuperação;</li><li>Visão geral;</li><li>Conteúdos (notícias, editais, acordos);</li><li>Comunicados;</li><li>Rádio Chofer;</li><li>Página inicial;</li><li>Benefícios;</li><li>Serviços do sindicato: cadastro, horários e responsáveis (E66);</li><li>Agenda virtual da equipe: pessoas atendidas (cadastro local, sem CPF), agenda do dia e da semana e novo agendamento pelo balcão ou telefone (E67); detalhe com histórico, presença, Pendente de registro, cancelar, remarcar, bloqueios e suspensão por faltas (E68); relatórios de atendimento com exportação em PDF ou planilha, na aba Relatórios de Agendamentos (E69);</li><li>Mídia;</li><li>Atividade;</li><li>Equipe e perfis;</li><li>Configurações.</li></ul></li><li>Perfis ADM, ADM Comunicação, COM, ATD e ADM Atendimento (E65, E66).</li><li>Tarefas automáticas de conteúdo.</li><li>Backup e deploy.</li></ul> | <ul><li>Qualquer chamada à API do sindicato.</li><li>Associado logado.</li></ul> |
| **2** | <ul><li>Entrar do associado: login, primeiro acesso, recuperar senha (E01).</li><li>Integração com a API (M17).</li><li>Área do associado: Início, Agendamentos, Notificações, Meus dados.</li><li>Cabeçalho conectado (sino, menu da conta, atalho Agendar).</li><li>Agendamentos no painel: versão mobile completa (os serviços entram na Fase 1, E66; a agenda e o balcão da equipe, E67; presença, bloqueios e faltas, E68; os relatórios, E69); ligar as pessoas atendidas ao Associado da API (E67).</li><li>Tarefas automáticas de agendamento.</li></ul> | — |
| **Fora desta versão** | <ul><li>Edição da Diretoria pelo painel (C15).</li><li>Migração de conteúdo do site atual (B1).</li><li>Carteirinha digital (RN40).</li><li>E-mail de avisos para associados (E19).</li><li>Mais de um perfil por pessoa (E09).</li><li>Formulário de filiação (RN03).</li></ul> | — |

---

## 2. Entidades e relações

Notação: `PK` chave primária · `FK` chave estrangeira · `UQ` única · `?` opcional · `enc` criptografado. Todas as tabelas têm `criado_em` e `atualizado_em` (UTC). Datas são guardadas em UTC e exibidas em America/Bahia (RNF06).

### 2.1 Equipe e acesso (Fase 1)

| Entidade | Campos | Regras |
|---|---|---|
| **PessoaEquipe** | `id` PK; `nome`; `email` UQ; `perfil` (ADM, ADM_COM, ADM_ATD, COM, ATD; E65); `situacao` (pendente, ativa, desativada); `email_verificado`; `duas_etapas_ativas`; `tentativas_erradas`; `bloqueada_ate?`; `ultimo_acesso?`; `filtro_agenda?` (JSON, RN21); `imagem?` (chave da foto de perfil no armazenamento, E78) | Um perfil só (E09). Sempre ≥ 2 Administradores gerais ativos (RN50); os ADMs por área não contam (E65). Desativar encerra as sessões e mantém o histórico; reativar volta com a senha e as duas etapas de antes (E41). Desativar também apaga a foto de perfil (E78). Depois de o ADM redefinir as duas etapas, a pessoa as ativa de novo no próximo login, e até lá a sessão não abre o painel (E41). É a tabela de usuários do Better Auth (E35). A senha fica em **ContaLogin** e o segredo TOTP em **DuasEtapas** (E36). |
| **ContaLogin** | gerida pelo Better Auth; `pessoa_id` FK; `provedor` (`credential` ou `google`); `senha_hash` | Senha com hash forte (RNF02). A conta `google` guarda só o identificador da pessoa no Google, sem tokens (E91). |
| **DuasEtapas** | gerida pelo Better Auth; `pessoa_id` FK; `segredo` enc; `codigos_recuperacao` enc | Segredo TOTP e códigos de recuperação, criptografados com `BETTER_AUTH_SECRET` (E36). |
| **SenhaAnterior** | `pessoa_id` FK; `senha_hash`; `criada_em` | Guarda o hash de cada senha nova, inclusive a atual, e só as N últimas (`equipe.senhas_anteriores_bloqueadas`, 3). A senha nova não pode ser igual a nenhuma delas (RN47, E37). Gravada na mesma transação da senha do login (`gravarSenha()`). |
| **Códigos de recuperação** | ficam em **DuasEtapas** (E36), não numa tabela própria | 8 por ativação (`equipe.codigos_recuperacao`), gerados pelo sistema no formato `XXXXX-XXXXX`, só maiúsculas e algarismos sem 0/O, 1/I/L; uso único, conferidos pelo plugin; redefinir as duas etapas invalida todos (RN49, E37). |
| **Convite** | `id`; `pessoa_id` FK; `token_hash` UQ; `expira_em` (+48 h); `usado_em?`; `criado_por?` FK | Reenviar invalida o anterior (`expira_em` = agora) (RN46). O convite só é gasto (`usado_em`) quando a pessoa conclui o aceite; até lá, reabrir o link recomeça do zero (E37). `criado_por` fica vazio quando o convite nasce pelo `pnpm criar-admin` (E33, E35). |
| **TokenSenha** | `id`; `sujeito` (equipe ou associado); `sujeito_id`; `token_hash` UQ; `expira_em` (+1 h); `usado_em?` | Uso único (RN48, RN52). Só o link mais novo vale, com um pedido por minuto (`equipe.link_senha_intervalo_segundos`). Não usa o reset do Better Auth (E38). |
| **RegistroAcesso** | `id`; `pessoa_id` FK; `ip?`; `navegador?`; `quando` | Cada entrada da equipe no painel: login, ativação das duas etapas e aceite do convite, na mesma transação que abre o painel (Marco Civil, art. 15; E90). Sem tela. Apagado depois de `guarda.logs_acesso_meses` pela T10 (E76). |
| **Sessao** | gerida pelo Better Auth; `pessoa_id`; `token`; `expira_em`; `ultimo_uso`; `criado_em` | Equipe: 2 h sem uso ou 12 h após o login (E05), conferidos a cada requisição com os valores do `Parametro` (E36). Associado: RN51. |
| **ResponsavelServico** (Fase 1, E66) | `pessoa_id` FK; `servico_id` FK; PK composta | Só para o perfil ATD (RN19). |

### 2.2 Conteúdo (Fase 1)

| Entidade | Campos | Regras |
|---|---|---|
| **Categoria** | `id`; `nome` UQ; `cor`; `ordem`; `escopos[]` (noticias, documentos, radio, beneficios†) | ADM e ADM Comunicação gerenciam, em Configurações › Categorias (RN08, E72): um ou mais lugares, ordem por Subir e Descer, e não se exclui nem se desmarca um lugar em uso (conteúdo em qualquer estado, versão no ar, episódio, parceiro). † `beneficios` é padrão adotado (§10, P1). |
| **Conteudo** (base comum) | `id`; `tipo` (noticia, edital, acordo); `slug` UQ por tipo; `titulo`; `estado` (rascunho, agendado, publicado, oculto, arquivado); `agendado_para?`; `agendado_por?` FK; `publicado_em?`; `ja_publicado` (bool); `motivo_oculto?`; `ocultado_em?`; `estado_antes_de_arquivar?`; `autor_id` FK; `categoria_id?` FK; `versao` (int); `revisao` (int); `revisao_publicada?` (int); `atualizado_por` FK | Ciclo de vida da RN10. `ja_publicado` controla a exclusão (RN54). `versao` é a versão publicada (E31); `revisao` sobe a cada salvamento que muda algo e detecta o conflito entre o rascunho do navegador e o do servidor (E02, E40); `revisao_publicada` é a revisão igual à versão no ar, e acompanha a `revisao` quando a cópia de trabalho volta a ficar igual a ela (E42, E47). `slug` fica nulo até a primeira publicação (E40) e é gerado nela (E42); depois, não muda (trigger `conteudo_slug_fixo`) e evita o caminho de um endereço antigo redirecionado (E75). Conteudo e Noticia são a cópia de trabalho; o site lê a versão publicada (`ConteudoVersao` de número `versao`). Há alterações ainda não publicadas quando o estado é publicado ou oculto e `revisao > revisao_publicada` (E42, E45, E47). Na hora marcada vai ao ar a cópia atual; `agendado_por` recebe o aviso se falhar (E44). `ocultado_em` é o “Retirado em” (não vem do `atualizado_em`); `estado_antes_de_arquivar` serve ao “Desfazer” do arquivamento (E45). |
| **Noticia** (1:1 com Conteudo) | `linha_fina?` (≤ 200); `lide`; `corpo` (JSON do Tiptap); `capa_midia_id?` FK; `capa_alt`; `capa_legenda?`; `assinatura`; `local?`; `palavras_chave[]`; `fixada_ate?` | Manchete = `titulo` (≤ 110). No rascunho, os textos podem ficar vazios; os obrigatórios são cobrados ao publicar (E40). Para publicar: manchete, lide, corpo com texto, assinatura e categoria; se houver capa, o texto alternativo dela, e o de toda imagem do corpo (RN15, E42). Só uma fixada por vez (RN58). `fixada_ate` é o fim exclusivo (00:00 na Bahia do dia seguinte ao escolhido); no rascunho e na agendada é a intenção, que vale ao publicar (E59). |
| **Documento** (1:1 com Conteudo; edital e acordo) | `tipo` (repete o do conteúdo, para o índice); `numero`; `numero_normalizado?` (UQ parcial por tipo, sem espaços sobrando e sem maiúsculas, E46); `subtipo` (edital: convocação, eleição, prestação de contas, outros; acordo: ACT, CCT); `data_documento?` (dia); `data_evento?` (dia e hora, UTC); `tem_vigencia`; `vigencia_inicio?`/`vigencia_fim?` (dias, fim ≥ início); `abrangencia`; `partes_signatarias`; `resumo` (≤ 400); `pdf_midia_id?` FK; `texto_pesquisavel`; `confirmado_oficial_por?` FK | Só o ADM altera; a COM vê e baixa (RN07, RN08, RN12). O selo Vigente, Encerrado ou Prazo é **calculado** pelas datas e não é estado (C2); a regra está no E46. Selo “Novo” na página Documentos por `documento.novo_dias` (E46, E60). Publicar, publicar alterações e agendar pedem a confirmação de versão oficial (E46). |
| **ConteudoLink** | `conteudo_id` FK; `tipo` (fonte, anexo); `titulo`; `url?`; `midia_id?`; `visivel`; `ordem` | — |
| **ConteudoVersao** | `conteudo_id` FK; `versao`; `snapshot` (JSON); `criado_por` FK; `criado_em` | Retrato completo do que foi ao ar, gerado a cada publicação (inclusive “Publicar alterações”); o salvamento automático não gera (E31, E42). UQ (`conteudo_id`, `versao`). Restaurável como rascunho. |
| **VisualizacaoDiaria** | `conteudo_id` FK; `dia` (data na Bahia); `total`; PK composta | Contador anônimo para “Mais lidas” (E30): sem cookie, IP ou pessoa; só conta notícia publicada (E59). O pedido é recusado acima de 1 KB (E89). A mesma conexão soma até 3 por notícia e por dia, com o controle só na memória (E95). |
| **Comunicado** | `id`; `titulo` (≤ 140, o que a faixa mostra); `texto` (≤ 1.000, texto simples, ao abrir); `link_conteudo_id?` FK ou `link_url?`; `inicio?`; `fim?` (vazios só no rascunho); `ordem_fila`; `estado` (rascunho, agendado, publicado, encerrado); `ja_publicado`; `publicado_em?`; `encerrado_em?`; `encerrado_por?` (vazio quando o sistema encerrou no fim); `criado_por` FK; `atualizado_por` FK | É faixa, não Conteudo (RN14, C3). O site e o seletor do painel seguem o relógio (`inicio ≤ agora < fim`); a T02 só acerta o estado (E58). No ar, só o começo não muda. Pode ser duplicado depois de encerrado. Rascunho nunca publicado pode ser excluído pelo ADM ou por quem criou (E07, E58). |
| **Episodio** | `id`; `numero` UQ; `youtube_id` UQ; `titulo` (≤ 120); `titulo_youtube?`; `canal_youtube?`; `resumo?` (≤ 200); `tema_categoria_id?` FK (escopo radio); `exibicao_em?` (obrigatória fora do rascunho); `duracao_seg?`; `capa_midia_id?` FK; `transcricao?` (≤ 150.000, E55); `ultimo_programa` (UQ parcial: só um true); `estado` (rascunho, agendado, publicado); `ja_publicado`; `publicado_em?`; `criado_por` FK; `atualizado_por` FK | Nenhum vídeo é guardado (RN17). Tema vem da Categoria (E15). A capa é a do YouTube, servida pela rota `/radio-chofer/capa/[youtubeId]`, ou a imagem da Mídia em `capa_midia_id` (E61). O site segue o relógio: agendado ou publicado com `exibicao_em ≤ agora` (E61). |
| **DestaqueHome** | `id`; `versao` (rascunho ou publicado); `posicao`; `item_tipo` (noticia, episodio, programa, chamada); `item_id?` (na Chamada, gerado no painel); `entra_em?`; `sai_em?`; `frase_chamada?` (nos outros tipos, opcional e até `home.frase_chamada_maximo`; na Chamada, obrigatória e até `home.chamada_frase_maximo`); só na Chamada: `foto_midia_id` FK Mídia, `foto_alt`, `texto_apoio` (até `home.chamada_apoio_maximo`), `botao_texto?` (até `home.chamada_botao_maximo`; vazio = padrão do destino), `destino` (filie_se, beneficios, servico, parceiro); `servico_slug?` (destino servico); `parceiro_id?` FK (destino parceiro, E64); `escolhido_por?` | Só o carrossel, com até `home.carrossel_maximo` (5) itens (E62); a lista “Em destaque” saiu (E63). A foto da Chamada fica presa pelo MidiaUso (`dono_tipo = destaque`). Só esta área controla a Home (E13). “Publicar alterações” copia o rascunho para o publicado. `sai_em > entra_em`. O site segue o relógio (`entra_em ≤ agora < sai_em`). |
| **PaginaInicial** | registro único (`id = 'home'`); `revisao`; `salvo_em?`; `salvo_por?` FK; `publicado_em?`; `publicado_por?` FK | Controle do rascunho da Home: a `revisao` detecta o conflito entre duas pessoas; o aviso de alterações compara o rascunho com o publicado (E62). |
| **Parceiro** | `id`; `nome`; `descricao?` (até `beneficios.descricao_maximo`, E64); `logo_midia_id?` FK (obrigatório para publicar); `categoria_id?` FK (obrigatória para publicar); `desconto_pct?` (0–100, obrigatório para publicar, salvo com `desconto_nao_divulgado`); `desconto_nao_divulgado` (o percentual fica vazio e o site mostra “Desconto exclusivo”, E64); `como_usar?`; `publico` (associado, associado e dependentes); `comeca_em?` (início do dia na Bahia); `vence_em?` (início do dia seguinte ao “Válido até”, exclusivo); `endereco_ou_site?`; `estado` (rascunho, agendado, publicado, arquivado); `ja_publicado`; `publicado_em?`; `arquivado_em?` | Só o ADM. Agendado quando `comeca_em` é futuro; vai para Arquivado ao vencer (RN57). O site segue o relógio (E64) e não mostra a data de validade, que fica só no painel. Logo até `beneficios.logo_maximo_bytes`, preso pelo MidiaUso (`dono_tipo = parceiro`). |
| **Midia** | `id`; `chave_r2`; `nome_arquivo`; `tipo` (imagem, pdf, documento); `mime`; `largura?`; `altura?`; `bytes`; `paginas?`; `variantes` (larguras das cópias WebP do site, E71); `alt?`; `legenda?` (“Legenda e crédito”); `pdf_de_documento` (veio do editor de documento, E95); `enviado_por` FK | Aceita JPG, PNG, WebP, HEIC, PDF, DOCX, XLSX, ODT e ODS, detectados pelos bytes; HEIC vira JPG; imagens acima de 2400 px são reduzidas e perdem os metadados (RN15, E39); cada imagem ganha cópias WebP de 480 a 2400 px para o site (E71). Até 10 MB; logo de parceiro até 2 MB (R7). HEIC até 65 megapixels e documento com até 10.000 itens no ZIP (limites técnicos, E89). ODT e ODS com macro são recusados, e o PDF é lido numa thread com limite de memória e de tempo (E95). O PDF do editor de documento só aparece para quem edita documento até ir ao ar (E95). |
| **MidiaUso** | `midia_id` FK; `dono_tipo`; `dono_id` | Mantida pelo servidor. Só pode excluir mídia sem uso (RN16). |
| **ConfigSite** | registro único (`id = 'site'`, JSON validado por Zod em `src/lib/config-site/esquema.ts`): contato (endereço, cidade, CEP, telefone, WhatsApp da recepção, e-mail, horário), mensagem pronta do Filiar-se, redes (Instagram, YouTube, Facebook, canal no WhatsApp; rede sem link fica escondida em todo o site, e, sem canal, o ícone do WhatsApp da barra e do rodapé abre a recepção, E57), missão, história (marcos com âncora, ano, título, resumo e texto); programa ao vivo (`programa`: ligado, canal, dias, início e fim na Bahia, editável por ADM e COM na área Rádio Chofer, E61) e contadores manuais (`contadores`: um número opcional por rede, `instagram`, `youtube` e `canalWhatsapp`; vazio esconde a linha, E62) | Fonte única do site (RN43). Atualiza em até 1 min. Criada com dados de exemplo junto com a estrutura do site; editada em Configurações › Site por ADM e ADM Comunicação, menos o `programa` (E72). |
| **RedirecionamentoUrl** | `origem` PK (normalizada por `normalizarCaminho`); `destino` (caminho deste site) | Preserva as URLs antigas (B2, D7). Carregada por `pnpm importar-redirecionamentos`; o proxy responde sempre 301 em cada página aberta, sem cache. Não aceita origem que esconda o site novo (os `CAMINHOS_DO_SITE_NOVO`, as páginas fixas e todo conteúdo com slug) nem cadeia (E75). |

### 2.3 Transversais (Fase 1)

| Entidade | Campos | Regras |
|---|---|---|
| **Atividade** | `id`; `quando`; `ator_tipo` (pessoa, sistema, associado); `ator_id?`; `acao`; `area`; `alvo_tipo`; `alvo_id`; `alvo_rotulo`; `detalhe` (JSON); `motivo?` | **Só inserção**: UPDATE e DELETE são bloqueados no banco (RNF04). Guardada por 5 anos (E25). A tela Atividade é do ADM geral, que vê tudo, e do ADM Comunicação, que vê só as áreas compartilhadas que ele vê no painel (lista de permitidas, sem Equipe, Acesso e Agendamentos), com filtros, detalhe e exportação em planilha só pelo ADM geral (E73). |
| **Parametro** | `chave` PK; `valor` (JSON); `descricao`; `regra` | Valores do `regras-de-negocio.md` §3, criados pela migração e lidos com cache de 60 s (T4, E35). Só o ADM altera, direto no banco. |
| **NotificacaoEquipe** | `id`; `pessoa_id` FK; `tipo`; `texto`; `link?`; `lida_em?` | Avisos do painel (RN59). A primeira é a publicação agendada que falhou, para quem agendou e os ADMs ativos (E44). O sino e o painel lateral seguem o E74 (cada pessoa lê e marca só as próprias; o link só é seguido dentro de `/painel/`); a `chave` única evita aviso repetido. A limpeza de 90 dias é da T10 (E76). |

### 2.4 Associado e agendamentos (Fase 2; Servico e ServicoHorario na Fase 1, E66; PessoaAtendida e Agendamento na Fase 1, E67)

| Entidade | Campos | Regras |
|---|---|---|
| **Associado** (cópia local da API) | `id`; `matricula` UQ; `cpf` enc; `cpf_hash` UQ; `nome`; `empresa`; `funcao`; `situacao` (ativo, inativo, pausado, desfiliado); `associado_desde`; `data_nascimento?`; `consultado_em` | Somente leitura no site (RN39). A última consulta vale por 24 h quando a API cai (E22). |
| **Dependente** | `id`; `associado_id` FK; `id_api` UQ; `nome`; `parentesco`; `ativo` | Vem da API (RN34). |
| **ContaAssociado** | `associado_id` PK/FK; `email` UQ; `email_pendente?`; `celular?`; `senha_hash`; `termos_versao`; `termos_aceitos_em`; `tentativas_erradas`; `bloqueada_ate?`; `ultimo_acesso` | RN51, RN53. Ao excluir, apaga esta linha e as notificações e cancela os agendamentos futuros (E24). |
| **AvisoAssociado** + **LeituraAviso** | Aviso: `id`; `tipo`; `titulo`; `texto`; `link?`; `para` (todos ou associado_id); `criado_em`. Leitura: `aviso_id`; `associado_id`; `lida_em` | Os avisos gerais são gravados **uma vez** e a leitura fica por associado (§11, T3). Guardados por 90 dias. |
| **Servico** | `id`; `nome`; `descricao`; `icone`; `duracao_min`; `capacidade`; `limite_mensal?` (vazio = sem limite); `local`; `aberto_no_site` (“Aparece no site”); `indisponivel` | Só o ADM cria e altera nome, descrição, ícone, capacidade, limite, indisponível, responsáveis e “Aparece no site”. O ATD responsável altera duração, horários e local (RN19, RN37). Sem excluir: desligado do site, fica só para a equipe (RN22, E66). As mudanças valem só para novos agendamentos (R15, na Fase 2). A Chamada da Home aponta para o `servico_id` (E66). |
| **ServicoHorario** | `servico_id` FK; `dia_semana` (0 = domingo); `inicio`; `fim` (várias faixas por dia) | Hora local da Bahia, sem conversão para UTC; faixas do mesmo dia não se sobrepõem (E66). |
| **PessoaAtendida** (Fase 1, E67) | `id`; `nome`; `nome_busca` (sem acento e em minúsculas, para a busca); `celular?` (só dígitos); `empresa?`; `matricula?` (UQ entre os titulares); `titular_id?` FK PessoaAtendida; `parentesco?`; `associado_id?` (ligação com o Associado da API, na Fase 2); `criado_por` FK; `atualizado_por` FK | Cadastro local de quem é atendido, enquanto a API (D1) não existe. **Sem CPF** e sem a situação da filiação (dado sensível): a recepção confere na hora. Titular: nome, celular e empresa obrigatórios. Dependente: ligado a um titular, com nome e parentesco; não tem dependente. Busca por nome, celular ou matrícula. Criar e editar vão para a Atividade. LGPD: D13. |
| **Bloqueio** + **BloqueioServico** (Fase 1, E68) | `id`; `de`; `ate` (dias da Bahia); `dia_inteiro`; `faixa_inicio?`; `faixa_fim?`; `motivo`; `criado_por` FK; `removido_em?`; `removido_por?` · N:N com Servico | Cancela, na mesma transação, os confirmados que ainda não começaram, com o motivo do bloqueio; a recepção avisa a pessoa (RN35, E68). Feriado é um bloqueio comum com todos os serviços. Remover só o que não terminou; os cancelados não voltam. |
| **Agendamento** | `id`; `servico_id` FK; `pessoa_atendida_id` FK (Fase 1, E67; no lugar de `associado_id` e `dependente_id`); `inicio`; `fim`; `estado` (confirmado, concluido, faltou, cancelado, pendente_registro); `origem` (site, balcao, telefone); `criado_por?` FK; `excecao_limite`; `motivo_excecao?` · da #83 em diante (E68): `cancelado_por_tipo?` (associado, equipe, bloqueio, sistema); `cancelado_por?` FK; `cancelado_em?`; `motivo_cancelamento?`; `mensagem_pessoa?` (a mensagem pronta para a recepção avisar); `presenca_por?` FK; `presenca_em?`; `bloqueio_id?` FK · na Fase 2: `consulta_api_em`; `reconferir` | Capacidade, 1 ativo por serviço e limite são conferidos **na mesma transação**, com lock por (pessoa atendida, serviço) e depois por (serviço, início), sempre nessa ordem (RNF05, E67). Capacidade: todo estado não cancelado. Ativo (RN25): confirmado com início no futuro. Limite (RN26): confirmado, pendente de registro, concluído e faltou, no mês do atendimento na Bahia. |
| **Remarcacao** (Fase 1, E68) | `id`; `agendamento_id` FK; `inicio_anterior`; `inicio_novo`; `por_tipo`; `por_id?`; `motivo` | Remarcar não conta novo uso nem confere o limite do mês novo (RN26, E68). |
| **Suspensao** (Fase 1, E68) | `id`; `pessoa_atendida_id` FK (na Fase 2, ligada ao associado ou dependente); `inicio`; `fim` (+15 dias); `falta_agendamento_id` FK; `encerrada_em?`; `encerrada_por?`; `motivo_encerramento?` | Vale por pessoa (E29) enquanto `fim` não passou. Encerra antes só ao corrigir uma falta e as faltas do mês ficarem abaixo do limite (E68). |

**Relações principais.**
- Associado 1:N Dependente.
- Associado 1:1 ContaAssociado.
- Servico N:N PessoaEquipe (responsáveis).
- Servico 1:N ServicoHorario.
- Servico N:N Bloqueio.
- Agendamento 1:N Remarcacao; PessoaAtendida 1:N Suspensao (Fase 1, E68).
- Agendamento N:1 Servico.
- Agendamento N:1 PessoaAtendida (Fase 1, E67); PessoaAtendida N:1 titular (dependentes) e, na Fase 2, N:1 Associado.
- Conteudo 1:1 Noticia ou Documento.
- Conteudo 1:N ConteudoVersao.
- Conteudo 1:N ConteudoLink.
- Midia N:N donos (via MidiaUso).
- Categoria 1:N Conteudo, Episodio e Parceiro.

---

## 3. Regras de negócio

As regras completas estão em `regras-de-negocio.md` (RN01–RN59). Aqui fica o resumo que orienta a implementação.

### 3.1 Acesso
- **Equipe.**
  - Entra por convite de 48 h: cria a senha (RN47), ativa as duas etapas pelo QR e recebe 8 códigos de recuperação (RN46, RN49).
  - Login com e-mail, senha e TOTP ou código de recuperação. Também pelo Google, para quem já tem acesso e usa o mesmo e-mail: os perfis de administração digitam o código do sistema; COM e ATD, não (E91). 5 erros bloqueiam por 15 min e avisam o ADM por e-mail (RN05, E21). Tentativas ao mesmo tempo não passam do limite, e 20 erros da mesma conexão em 15 minutos, em qualquer conta, fazem aquela conexão esperar sem contar na conta de ninguém (E92).
  - Recupera a senha sozinha: link de 1 h, resposta genérica, encerra as outras sessões e envia e-mail de senha alterada (RN48). A troca pelo link libera a conta bloqueada (E38).
  - Altera a própria senha pelo menu da conta: pede a senha atual, mantém a sessão atual, encerra as outras e envia o M03. A senha atual errada conta no mesmo limite do login; a conta bloqueada não derruba a sessão aberta (E98).
  - Troca o aparelho das duas etapas pelo menu da conta: pede a senha atual e um código do aparelho atual ou de recuperação, mostra o QR code novo por 10 minutos e só troca com o código certo do aparelho novo. Senha e códigos errados contam no mesmo limite do login. No fim, gera códigos de recuperação novos, encerra as outras sessões e envia o M15 (E98).
  - Sessão: 2 h sem uso ou 12 h (E05).
  - Sempre ≥ 2 Administradores gerais ativos (RN50); ADM Comunicação e ADM Atendimento não contam (E65).
  - As três regras de segurança são fixas (C9).
- **Associado (Fase 2).**
  - Primeiro acesso com CPF e matrícula conferidos na API; cria e-mail e senha e aceita os termos (RN02).
  - Login com CPF e senha; a filiação é conferida a cada login (RN01).
  - Senha com mínimo de 8 caracteres; 5 erros bloqueiam por 15 min; sessão de 30 dias com “Lembrar de mim” (RN51).
  - A situação da filiação só aparece depois de CPF e senha corretos (RN51).
  - Recuperação com resposta genérica e link de 1 h (RN52).
  - Trocar e-mail ou senha pede a senha atual; o novo e-mail é confirmado por link de 24 h (RN53).
  - API fora do ar: vale a última consulta de até 24 h (E22).

### 3.2 Conteúdo
- **Ciclo de vida:** Rascunho → Agendado ou Publicado → Oculto (com motivo) ou Arquivado → restaurar como Rascunho (RN10, RN11). Qualquer estado, menos o arquivado, pode ser arquivado, também em lote, com “Desfazer”; “Mostrar no site” volta a versão que estava no ar (E45).
- **Sem aprovação.** Ações sensíveis pedem confirmação e vão para a Atividade (RN09). O “Desfazer” do arquivamento não pede confirmação, mas vai para a Atividade (E45).
- **Exclusão definitiva:** só de rascunho nunca publicado, pelo autor ou pelo ADM (RN54).
- **Versões:** são guardadas a cada publicação e podem ser restauradas como rascunho, sem tirar a atual do ar (E31, E45).
- **Editar o que está no ar:** o editor salva uma cópia de trabalho; o site só muda em “Publicar alterações”, e “Descartar alterações” volta a cópia para a versão publicada (E42). O aviso de alterações não publicadas compara o conteúdo com a versão no ar, não o número de gravações: mudar e desfazer não deixa aviso, e salvar sem mudar nada não grava nem vai para a Atividade (E47).
- **Documentos oficiais:** só o ADM, só em PDF e com confirmação de versão oficial a cada ida ao ar (RN12, E46); com o documento agendado, nada troca o PDF confirmado (E95). A Comunicação não anexa a uma notícia o PDF que ainda não foi ao ar; o que já estava na notícia (na cópia de trabalho ou no ar) continua (E96). O selo de vigência é calculado (C2, E46). Aviso 2 dias antes do fim da vigência (RN44, E74). O PDF é aberto ou baixado no painel por `/painel/documentos/[id]/pdf`, que confere a permissão (E46). **No site** (E60): abas Editais (agrupados pelo mês da publicação, filtro de tipo e ano da publicação) e Acordos coletivos (pelo início da vigência, com o quadro do ano e filtro desse ano); busca no título, número, resumo, abrangência, partes e texto pesquisável; destaque e “Faltam N dias” pela mesma regra do selo Prazo; documento aberto em `/documentos/{editais|acordos-coletivos}/[slug]` (N18); PDF público em `/documentos/{aba}/[slug]/pdf?modo=abrir|baixar`, só do que está no ar (versão publicada), com `private, no-cache`. O que não está no ar responde 404.
- **Comunicado:**
  - é faixa em todas as páginas com o título (até 140 caracteres), com período; o texto (até 1.000) aparece ao abrir o comunicado, na janela e na página Comunicados (E58);
  - entra e sai do ar sozinho e alterna na fila;
  - “Encerrar agora” pede confirmação;
  - pode ser duplicado (RN14);
  - no ar, edita o título, o texto, o link e o fim, mas não o começo; a faixa alterna a cada `comunicados.alternar_segundos` (para com o mouse em cima, com o foco dentro e com a janela aberta), o título abre uma janela com o título e o texto, e o X do visitante guarda os fechados num cookie; a página `/comunicados` (Notícias › Comunicados no menu, e no rodapé) mostra todos os no ar em cartões que abrem a mesma janela, inclusive os fechados, com as notícias recentes ao lado (E58).
- **Episódio:** usa o link do YouTube e o player só carrega no clique, com legendas em português como preferência e a transcrição colada em “Ler transcrição” (E55). Título, canal e capa vêm do oEmbed; a duração, da Data API quando houver a chave (D4), ou é digitada. Estados rascunho, agendado e publicado; o site segue o relógio; “Tirar do site” volta a rascunho e só o rascunho que nunca foi ao ar pode ser excluído. Marcar “Último programa” substitui o anterior (RN17, R12). A capa nunca é pedida ao Google pelo navegador do visitante (E61).
- **Home:** só a área Página inicial controla os destaques, com rascunho e “Publicar alterações” (E13). No editor, o link “Destacar na Home” só vale para notícia publicada; no rascunho fica travado (E43). O carrossel, “Tirar do ar agora”, a prévia e a Home pública seguem o E62; o tipo Chamada, a saída da lista “Em destaque” e o visual do carrossel seguem o E63.
- **Topo do site:** logo, menu, tema e “Filiar-se”, sem busca e sem telefone (E63); a faixa de comunicado continua como no E58. O guia visual está em `docs/design.md`.
- **Movimento e temas:** a interface responde ao mouse e ao toque com os tempos do E83; entre o claro e o escuro só as cores mudam, e “reduzir movimento” deixa só o esmaecer.
- **Notícia fixada:** uma por vez no topo da página Notícias (RN58). Fixar vale ao publicar; na publicada, vale na hora. Só a fixação válida desafixa as outras publicadas, e o site segue o relógio (E59).
- **Parceiro:** período com “Começa em” e “Válido até”, em dias no horário da Bahia; ao vencer, sai do site pelo relógio e é arquivado sozinho (RN57, E64).
- **Imagens:** JPG, PNG, WebP e HEIC (convertido); o texto alternativo é obrigatório para publicar (RN15), menos no logo do parceiro, que o gera a partir do nome (“Logo de <nome>”, E64). Só pode excluir mídia sem uso (RN16). O site serve a cópia WebP do tamanho mostrado; o painel, o original (E71). No site, as fotos do corpo da notícia baixam só perto de aparecer, com a largura e a altura da Mídia, e as dos outros slides do carrossel da Home esperam a foto do primeiro (E87). A Mídia também aceita PDF, DOCX, XLSX, ODT e ODS; SVG, GIF, Office com macro (E39) e LibreOffice com macro (E95) ficam de fora, assim como HEIC acima de 65 megapixels e documento adulterado (E89). Nos detalhes, a imagem abre inteira numa janela por cima da Mídia, com zoom por botões, roda, pinça, duplo clique, toque duplo e teclado, e fecha pelo X, pelo Esc, pelo voltar do celular e por um clique no fundo, fora da imagem; o PDF abre no leitor do navegador pela rota do painel (`inline`), e o documento tem “Baixar” com o nome original. O “Copiar link” continua baixando (E53).
- **Sem internet:** só o rascunho do editor fica guardado no navegador (E02).

### 3.3 Agendamentos (Fase 2; a agenda e o balcão da equipe na Fase 1, E67)
- **Fase 1 (E67):** só a equipe marca, pelo balcão ou pelo telefone, para uma pessoa do cadastro local (sem CPF e sem conferir a filiação no sistema). Valem a antecedência (RN24), a capacidade (RN36), o 1 ativo por serviço (RN25) e o limite mensal com exceção (RN26, RN33). Serviço indisponível não recebe agendamento.
- **Fase 1, dia a dia (E68):** detalhe com histórico (da Atividade); presença “Atendido · Faltou” só a partir do horário e “Corrigir presença” com motivo; cancelar e remarcar com motivo e mensagem pronta, que a recepção manda por telefone ou WhatsApp (sem e-mail); bloqueios na aba Bloqueios; a suspensão por faltas vale por pessoa atendida, com exceção só pelo ADM geral e pelo ADM Atendimento, com motivo.
- **Fase 1, escolha do dia (E70):** a data do topo da Agenda é o campo de data do aparelho, com as setas pequenas ao lado e o título por extenso; na Semana, o dia escolhido mostra a semana dele. Olhar não tem limite de antecedência (RN24 vale para marcar), e uma escolha é uma entrada só no histórico do navegador.
- **Confirmação:** automática, depois de conferir a filiação. Só horários livres, com até 30 dias de antecedência (RN23, RN24).
- **Por pessoa** (associado ou dependente):
  - 1 agendamento ativo por serviço (RN25);
  - limite mensal pela data do atendimento: conta confirmado, pendente de registro, concluído e faltou, no mês da Bahia; cancelado não conta; remarcar não conta (RN26, E67).
- **Pelo associado:** cancela ou remarca até 2 h antes (RN27).
- **Pela equipe:** cancelar ou remarcar exige motivo e avisa o associado (RN28).
- **Lembretes:** 1 dia antes e 2 h antes; sem e-mail, não há lembrete (RN29).
- **Presença:**
  - a ação é “Atendido · Faltou” e o estado é Concluído ou Faltou (E18);
  - às 23h59 sem registro, o atendimento vira Pendente de registro;
  - o responsável é avisado e o ADM recebe um resumo diário (RN30, E16);
  - pendentes ficam fora do relatório.
- **Faltas:** 2 no mês do calendário suspendem a pessoa por 15 dias (RN31, E29).
- **Filiação deixa de ser ativa:** os agendamentos futuros são cancelados, com aviso. Falha da API nunca cancela (RN32, E22).
- **Balcão:**
  - só pelos responsáveis do serviço;
  - exceção ao limite com motivo;
  - o limite nunca é ultrapassado pelo site (RN33, R14).
- **Bloqueio:** cancela e avisa quem já tinha horário (RN35).
- **Capacidade:** atendimentos por horário (RN36).
- **Relatórios:** realizado = presença registrada (Concluído), contado pelo dia do atendimento na Bahia; o remarcado conta uma vez, no horário final. Ficam na aba Relatórios de Agendamentos, por Dia, Mês, Ano ou Personalizado (até 366 dias) e por serviço. A exportação em PDF ou planilha (.xlsx) é gerada na hora, não fica no servidor e vai para a Atividade na mesma transação (RN38, E25, E69).

### 3.4 Notificações e e-mail
- O e-mail é só transacional (RN59).
- Avisos do sindicato aos associados são gerados ao publicar edital, acordo, comunicado ou parceiro (E20). O do parceiro fica para a Fase 2, junto com as Notificações do associado (E64).
- O catálogo completo está na §7.

### 3.5 LGPD e guarda
- CPF criptografado, com hash para busca, e mascarado na tela (RNF03).
- Filiação é dado sensível (E03).
- Prazos provisórios (E25):
  - atendimentos: 5 anos;
  - Atividade: 5 anos;
  - logs de acesso (`registro_acesso`, E76): 6 meses;
  - notificações: 90 dias;
  - conta inativa: aviso após 2 anos sem login e exclusão do acesso 30 dias depois.
- Excluir o acesso: E24.
- Privacidade na agenda: RN56.

---

## 4. Permissões

Tudo é conferido **no servidor**, em toda ação (RNF01); esconder o botão não basta. ADM é o Administrador geral; ADM_COM e ADM_ATD são o ADM Comunicação e o ADM Atendimento (E65). Legenda: ✔ pode · ◐ condicional (ver nota) · — não pode.

| Recurso / ação | ADM | ADM_COM | ADM_ATD | COM | ATD | ASS | VIS |
|---|---|---|---|---|---|---|---|
| Ver o site público | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Notícia: criar, editar, publicar, agendar, ocultar, arquivar, restaurar (de qualquer autor) | ✔ | ✔ | — | ✔ | — | — | — |
| Notícia: excluir rascunho nunca publicado | ✔ | ✔ | — | ◐ só o autor | — | — | — |
| Fixar notícia; ver e restaurar versões | ✔ | ✔ | — | ✔ | — | — | — |
| Edital, acordo e convenção: criar, publicar, substituir, arquivar | ✔ | ✔ | — | — | — | — | — |
| Edital, acordo e convenção: ver e baixar no painel | ✔ | ✔ | — | ✔ | — | — | — |
| Comunicados | ✔ | ✔ | — | ✔ | — | — | — |
| Rádio Chofer (episódios e programa ao vivo) | ✔ | ✔ | — | ✔ | — | — | — |
| Página inicial (destaques) | ✔ | ✔ | — | ✔ | — | — | — |
| Mídia: ver (e abrir o PDF pelo painel, E53), enviar, editar texto alternativo, excluir sem uso | ✔ | ✔ | — | ✔ | — | — | — |
| Benefícios (parceiros) | ✔ | ✔ | — | — | — | — | — |
| Categorias | ✔ | ✔ | — | — | — | — | — |
| Configurações › Site | ✔ | ✔ | — | — | — | — | — |
| Equipe: convidar, reenviar e cancelar convite, editar, nova senha, redefinir duas etapas, desativar, reativar (E41) | ✔ | — | — | — | — | — | — |
| Meu perfil: foto e nome (◐ só o próprio, E78) | ◐ | ◐ | ◐ | ◐ | ◐ | — | — |
| Atividade: ver (o ADM Comunicação só as áreas compartilhadas que vê no painel, E73) | ✔ | ✔ | — | — | — | — | — |
| Atividade: ver todas as áreas (Equipe, Acesso, Agendamentos, Serviços) e os filtros de atendimento | ✔ | — | — | — | — | — | — |
| Atividade: exportar | ✔ | — | — | — | — | — | — |
| Visão geral e notificações do painel | ✔ | ✔ | ◐ só notificações | ✔ | ◐ só notificações | — | — |
| Serviços: ver a lista (o ATD e o ADM Atendimento em “Somente consulta” no que não alteram, E66) | ✔ | — | ✔ | — | ✔ | — | — |
| Serviços: criar, alterar nome, ícone, limite e responsáveis, abrir no site | ✔ | — | — | — | — | — | — |
| Serviços: alterar duração, horários e local | ✔ | — | — | — | ◐ só os seus | — | — |
| Bloquear horário | ✔ | — | ✔ todos os serviços | — | ◐ só os seus | — | — |
| Agenda: ver grade e nomes | ✔ | — | ✔ todos os serviços | — | ✔ todos os serviços (só consulta nos de outros, RN56) | — | — |
| Pessoas atendidas: buscar, cadastrar, editar (E67) | ✔ | — | ✔ | — | ✔ | — | — |
| Agenda: abrir detalhe (com histórico), presença e corrigir presença, cancelar, remarcar, balcão, exceção ao limite (E68) | ✔ | — | ✔ todos os serviços | — | ◐ só os seus | — | — |
| Agenda: marcar para pessoa suspensa (exceção à suspensão, com motivo, E68) | ✔ | — | ✔ todos os serviços | — | — | — | — |
| Histórico do associado no detalhe | ✔ tudo | — | ✔ tudo | — | ◐ só os seus serviços | — | — |
| Relatórios e exportação (aba de Agendamentos, E69) | ✔ todos | — | ✔ todos | — | ◐ só os seus | — | — |
| Área do associado: os próprios dados, agendamentos (para si e dependentes), notificações | — | — | — | — | — | ✔ | — |
| Filiar-se (WhatsApp) | — | — | — | — | — | — | ✔ |

---

## 5. Telas por fase

Os IDs do Figma estão em `analise-figma.md` §1. As correções estão em `correcoes-figma.md`.

### Fase 1
- **Site:**
  - Home, Notícias e notícia aberta;
  - Sindicato (Instituição, Diretoria estática, Benefícios);
  - Documentos (Editais, Acordos e documento aberto, N18: E60);
  - Rádio Chofer e Contato;
  - Comunicados (`/comunicados`, sem frame: E58);
  - menu mobile de visitante, 404, Política de privacidade, Termos de uso (só texto, D6) e aviso de cookies;
  - cabeçalho, menu e rodapé **sem “Entrar”** (N13).
- **Painel · acesso:**
  - login, duas etapas e código de recuperação;
  - esqueci minha senha, link enviado e nova senha;
  - convite (criar senha, duas etapas, códigos) e convite inválido;
  - sessão expirada (N3);
  - e-mails da equipe (N6).
- **Painel · conteúdo:**
  - Visão geral, notificações e busca global Ctrl K (E74);
  - Conteúdos: lista, Comunicação, menu Criar, edição rápida, calendário;
  - Editor: notícia, documento, confirmar, pré-visualizar, histórico de versões (N14), conflito de versões (N4);
  - Comunicados (e mobile), Rádio Chofer, Página inicial, Benefícios, Mídia.
- **Painel · atendimento:**
  - Serviços e horários (ATD, ADM), editar e novo, e a versão mobile (E66);
  - Agenda do dia (ATD, todos os serviços, outro responsável, ADM) e da semana, Pessoas atendidas e Agendar no balcão com exceção ao limite (E67). Detalhe com histórico, presença pendente (244:37671), cancelar, remarcar, aba Bloqueios e aba Atendimentos da pessoa atendida (E68).
- **Painel · administração:**
  - Atividade: lista por dia com filtros em seletores, detalhe só leitura e Exportar planilha (E73);
  - Equipe e perfis: convidar, editar, menu de ações, redefinir duas etapas, desativar (N5);
  - Menu da conta no avatar: Editar perfil (foto e nome), Alterar senha, Trocar o aparelho das duas etapas (E98), Tema e Sair; no celular, folha “Sua conta” (E78);
  - Configurações: Site, Categorias e Regras de segurança (só leitura, “Regras fixas do sistema”, RF55);
  - 403 (N1) e 500 (N2).
- **Painel · mobile:** Visão geral, Conteúdos, Editor, Login, Comunicados. No celular e no tablet em pé, o painel segue esses frames, com a barra de baixo e o “Mais” (E49). As demais telas do painel não têm frame mobile: seguem o padrão do E50 e também não podem quebrar no celular, no tablet e em telas baixas (E48).

### Fase 2
- **Entrar:**
  - Login (com erro e bloqueio no padrão do E23), acesso bloqueado;
  - primeiro acesso e filiação inativa;
  - recuperar senha com a mensagem genérica (E03);
  - nova senha e link vencido (N7);
  - sistema indisponível (N11).
- **Cabeçalho conectado:** sino, menu da conta, atalho Agendar e menu mobile conectado.
- **Área do associado:**
  - Início;
  - Agendamentos (lista, cancelar);
  - Novo agendamento 1-2-3 (limite, suspensão, horário tomado N10);
  - Remarcar;
  - Notificações;
  - Meus dados (e-mail pendente N8, excluir acesso N9).
- **Painel · agendamentos:**
  - Agenda do dia (ATD, todos os serviços, outro responsável, ADM, pendente);
  - detalhe, cancelar, remarcar, balcão e exceção;
  - bloquear horário (os Serviços e horários entram na Fase 1, E66);
  - Relatórios (ADM, ATD) e exportar, com o mobile (entram na Fase 1, E69);
  - mobile: agenda.
- **E-mails do associado** (N12, N15).

**Estados não desenhados** seguem o padrão do E23:
- Alerta 2.0 nos formulários;
- vazio com ícone, frase e ação;
- Skeleton ao carregar;
- AlertDialog nas confirmações;
- Sonner nos avisos rápidos (6 s; erros ficam até fechar).

---

## 6. Tarefas automáticas (pg-boss)

Todas as tarefas são idempotentes, com nova tentativa e registro de falha (RNF13). Horários em America/Bahia.

| # | Tarefa | Quando | O que faz | Fase |
|---|---|---|---|---|
| T01 | Publicar agendados | No horário (job por item) | Notícia ou documento agendado → publicado com a cópia atual; gera versão, Atividade (com o atraso, se o servidor estava fora do ar) e, se for documento, aviso aos associados (Fase 2). Pedido único por (item, hora marcada), posto na fila na transação de quem agendou; pedido velho não faz nada. Tentativas pelo `Parametro` (`tarefas.*`). Se quem agendou não pode mais publicar, falha direto, sem novas tentativas (E95). Falha de vez → volta a Rascunho; notificação e e-mail M06 para quem agendou (se ainda puder publicar, E95) e os ADMs ativos (E21, E44). | 1 |
| T02 | Comunicados | No início e no fim do período | Acerta o estado (agendado → publicado → encerrado) e grava a Atividade (`comunicado.entrar_no_ar` e `comunicado.sair_do_ar`, ator sistema) com o atraso; a publicação pela pessoa grava `comunicado.publicar`. A faixa já segue o relógio; pedido velho não faz nada (E58). | 1 |
| T03 | Episódios agendados | No horário | Acerta o estado (agendado → publicado) e grava `episodio.entrar_no_ar` com o ator sistema e o atraso. O site já segue o relógio; pedido velho não faz nada (E61). | 1 |
| T04 | Destaques da Home | Em `entra_em` e `sai_em` | Grava `destaque.entrar_no_ar` e `destaque.sair_do_ar` com o ator sistema e o atraso, e revalida a Home. Um pedido por (item, virada, hora), posto na transação de “Publicar alterações”; pedido velho não faz nada. O site já segue o relógio (E62). | 1 |
| T05 | Notícia fixada | Em `fixada_ate` | Desafixa (limpa o campo e registra na Atividade). Um pedido por (notícia, data); pedido velho não faz nada. O site já segue o relógio (E59). | 1 |
| T06 | Parceiros | Diário 00h05 (Bahia) + no horário | Agendado → publicado; vencido → arquivado. O site já segue o relógio: a tarefa só acerta o estado e grava a Atividade (E64). | 1 |
| T07 | Tarefas da Visão geral | Diário 07h00 | Notificações: vigência em 2 dias, rascunhos parados há mais de 7 dias, imagens sem texto alternativo, parceiro vencendo (P5). Só pessoas ativas que podem corrigir; o rascunho, só ao autor. A chave é pela situação, não pelo dia: vigência e parceiro pela data do fim, rascunho pelo `atualizado_em`, imagens um resumo por semana ISO. A lista “Precisa de atenção” da tela é calculada na hora (E74). | 1 |
| T08 | Conversão de mídia | No envio, sem fila (E39) | HEIC → JPG; redução de tamanho e remoção dos metadados; cópias WebP para o `srcset` do site (E71). A extração do texto do PDF (P3) é feita no envio do documento oficial, com tempo máximo e teto de páginas do `Parametro`; se falhar, o envio segue sem texto (E46). A leitura roda numa thread separada, com limite de memória (E95). | 1 |
| T09 | Backup | Diário 03h00 (Bahia) | Container próprio (`infra/backup/`), fora do Next: dump conferido com `pg_restore --list`, criptografado com a chave pública do age, assinado com o minisign e enviado a um bucket privado no Backblaze B2, no nome do sindicato (o servidor do sindicato, por SFTP, fica como segunda cópia opcional); rotação 7/4/12 pelos nomes; arquivos do R2 aos domingos; falha → e-mail ao responsável técnico. `backup agora` para o teste de restauração e o deploy. A restauração recusa cópia sem assinatura válida e não usa o administrador do banco (E27, E76, E93; `docs/backup.md`). | 1 |
| T10 | Limpeza | Diário 04h00 (Bahia) | Registros de acesso com mais de `guarda.logs_acesso_meses`, notificações com mais de `guarda.notificacoes_dias`, tokens vencidos (link de nova senha, convite, verificação, sessão). Registra as contagens na Atividade, como sistema (E25, E76). | 1 |
| T11 | Lembretes | 1 dia antes e 2 h antes | E-mail e notificação (RN29). | 2 |
| T12 | Pendente de registro | Diário 23h59 (Bahia) | Todo confirmado que já terminou → pendente, com a Atividade do sistema; recupera o dia em que não rodou (`missed: "once"`). Um aviso por responsável (com os seus serviços) e, em todo dia com pendência em aberto, o resumo a cada ADM geral e ADM Atendimento ativo, sem duplicar (chave única por dia e destinatário). Sem e-mail (E16, E68). | 1 (E68) |
| T13 | Suspensão | Na 2ª falta do mês | Cria a suspensão na transação da falta (RN31), contando os dias a partir da data do atendimento da falta. Não há tarefa de encerrar: a suspensão vale enquanto o fim não passou (E68). | 1 (E68) |
| T14 | Verificação da filiação | Diário 02h00 + no login | Atualiza a cópia local; se não ativo, cancela os agendamentos futuros e avisa. Falha da API não cancela nada (RN32, E22). | 2 |
| T15 | Avisos do sindicato | Ao publicar edital, acordo, comunicado ou parceiro | Cria o aviso (E20). | 2 |
| T16 | Contas inativas | Diário | 2 anos sem login → e-mail; 30 dias depois → exclusão do acesso (E25). | 2 |
| T17 | Agregar visualizações | Contínuo (upsert) | Contador diário (E30), pelo aviso do navegador à rota `POST /api/noticias/visualizacao` (E59), até 3 por conexão, notícia e dia (E95). | 1 |

---

## 7. E-mails

Todos os e-mails são enviados por SMTP (D2), com modelos em React Email e remetente `nao-responda@`. Nenhum deles é de marketing (RN59).

| # | E-mail | Para | Fase | Desenho |
|---|---|---|---|---|
| M01 | Convite para a equipe (48 h) | Pessoa convidada | 1 | 265:40803 |
| M02 | Redefinir senha (1 h) | Equipe | 1 | 265:40830 |
| M03 | Senha alterada | Equipe | 1 | 265:40852 |
| M04 | Conta bloqueada por tentativas | Pessoa e ADMs | 1 | N6 |
| M05 | Duas etapas redefinidas | Pessoa | 1 | N6 |
| M06 | Publicação agendada falhou | Quem agendou e ADMs ativos (E44) | 1 | 295:43916 |
| M07 | Redefinir senha (1 h) | Associado | 2 | N12 |
| M08 | Senha alterada | Associado | 2 | N12 |
| M09 | Confirmar novo e-mail (24 h) + aviso ao e-mail antigo | Associado | 2 | N12 |
| M10 | Agendamento confirmado (site ou balcão) | Associado | 2 | N12 |
| M11 | Lembrete (1 dia e 2 h) | Associado | 2 | N12 |
| M12 | Agendamento remarcado | Associado | 2 | N12 |
| M13 | Agendamento cancelado (equipe, bloqueio ou filiação), com motivo | Associado | 2 | N12 |
| M14 | Seu acesso será excluído (conta inativa) | Associado | 2 | N15 |
| M15 | Aparelho das duas etapas trocado (E98) | Pessoa | 1 | Sem frame, segue o M05 |

---

## 8. Requisitos não funcionais

Valem os RNF01–RNF15 de `requisitos.md`, com os ajustes de E05, E22, E26, E28, E48, E49 e E50. Os pontos principais:

- **Desempenho:** LCP abaixo de 2,5 s em 4G; páginas públicas renderizadas no servidor e revalidadas ao publicar; player do YouTube só no clique.
- **Acessibilidade:** WCAG 2.1 AA; temas claro e escuro com os tokens do Figma. Pelo teclado, o seletor de filtro troca a lista uma vez, meio segundo depois da última tecla (na hora com Enter, Tab ou ao sair do campo), sem perder o foco e com uma entrada só no Voltar (E97).
- **Responsividade (RF10, RNF10, E48):**
  - site e painel em desktop, celular e **tablet com toque, em pé e deitado** (uma operadora usa tablet para trabalhar);
  - janela reduzida, tela dividida e notebook baixo, sem rolagem lateral, item esmagado, texto cortado ou sobreposto; em tela baixa, menus e painéis fixos rolam;
  - no toque, alvos de pelo menos 44 px e nenhuma ação só com hover;
  - os tamanhos ficam num lugar só, o objeto `RESPONSIVO` do `playwright.config.ts` (perfis e varredura da janela);
  - conferido pela skill `conferir-responsivo` e por e2e `@responsivo`, que rodam nos projetos do `playwright.config.ts` (um por perfil de `RESPONSIVO`; no CI, todos menos o `notebook`, que tem a mesma tela do `chromium`, E77);
  - painel abaixo do `lg` (celulares e tablets em pé): barra de baixo, “Mais” em folha inferior, Conteúdos e editores como nos frames mobile (E49); telas sem frame mobile seguem o padrão do E50.
- **SEO:**
  - título, descrição e imagem de compartilhamento por página (a capa da notícia é a imagem padrão, P4); as páginas fixas e a 404 usam `metadadosDaPagina`, e a 404 sai com o `noindex` que o Next já põe (E75);
  - mapa do site em `/sitemap.xml`, com as páginas fixas, as notícias e os documentos no ar (E75);
  - só a produção é indexada: `INDEXAR_SITE=true`; sem ela, `robots.txt` com `Disallow: /` e `X-Robots-Tag: noindex` (E75);
  - **redirecionamentos 301 das URLs antigas** (B2), carregados por `pnpm importar-redirecionamentos` (E75).
- **Infraestrutura (E26–E28):**
  - Cloudflare na frente: DNS, CDN, certificado e WAF;
  - VPS com Docker para a aplicação e o Postgres;
  - Cloudflare R2 para arquivos;
  - homologação e produção via GitHub Actions, num runner próprio do servidor; até haver domínio (D14), a homologação roda numa VPS da Oracle com HTTPS do Caddy em sslip.io, sem Cloudflare (E81, `docs/implantacao.md`);
  - backup diário criptografado, com teste trimestral.
- **Qualidade:** testes automáticos das regras de agendamento (lista em `stack.md` §6); testes de permissão por perfil; monitoramento com Sentry.

---

## 9. Riscos e pontos em aberto

| # | Risco / ponto | Impacto | Mitigação | Dono |
|---|---|---|---|---|
| X1 | **API do sindicato** sem documentação ainda (D1). | Toda a Fase 2. | Módulo isolado com versão simulada; contrato definido antes da Fase 2; última consulta de 24 h (E22). | Cliente (Leandro) |
| X2 | **Servidor (VPS)** ainda não definido (D8). | Deploy da Fase 1. | Definir com o Leandro no início; a homologação pode rodar num VPS provisório. | Cliente |
| X3 | **Conteúdo real** e **textos jurídicos** pendentes (D5, D6, D9). | Publicação. | O layout já aceita os textos; checklist 246:19523. | Cliente / advogado |
| X4 | **Lista de URLs antigas** (D7). | SEO na troca de site. | Tabela de redirecionamentos carregada antes da virada. | Cliente |
| X5 | **Entrega de e-mail** (SPF, DKIM, DMARC) (D2). | Convites e senhas da equipe na Fase 1. | Configurar o domínio cedo; testar com mail-tester. | Cliente + dev |
| X6 | **HEIC**: o `sharp` que vem pronto não lê HEIC. | Envio de fotos do iPhone. | Decodificação em WebAssembly (`heic-decode`), igual em todo ambiente, com teste automático que converte um HEIC de exemplo (E39). | Dev |
| X7 | **Corrida em agendamento** com capacidade maior que 1. | Dois associados no mesmo horário. | Lock por (serviço, início) + recontagem na transação; teste de concorrência (RNF05). | Dev |
| X8 | **Volume de avisos** para todos os associados (E20). | Crescimento da tabela. | Aviso gravado uma vez, com leitura por associado (T3). | Dev |
| X9 | **Prazos de guarda** provisórios (E25). | LGPD. | Prazos em parâmetros; validação do advogado (D9). | Advogado |
| X10 | **Correções e telas novas no Figma** (`correcoes-figma.md`, N1–N15). | Fidelidade visual. | Corrigir antes do ticket da tela correspondente. | Design |
| X11 | **Chave do YouTube** (D4). | Duração automática. | Sem a chave, a duração é digitada à mão. | Cliente |

---

## 10. Padrões adotados sem pergunta

Pode vetar qualquer um. Os itens seguem convenções de mercado ou a direção já dada nas decisões.

| # | Padrão | Motivo |
|---|---|---|
| P1 | As categorias de parceiro (Saúde, Educação, Beleza, Serviços) vêm de **Configurações › Categorias**, com o escopo “Benefícios”. | Mesmo modelo do E15; nada fica fixo no código. |
| P2 | Slug gerado a partir do título na primeira publicação e único por tipo; depois disso, não muda (travado no banco). Editar o endereço, com 301 automático, fica para quando for pedido (E75). | SEO (B2). |
| P3 | O texto pesquisável do documento é extraído do PDF automaticamente no envio e pode ser corrigido no editor. | R20. |
| P4 | A imagem de compartilhamento da notícia é a capa; a descrição é a linha fina. | RNF08, sem campos novos no editor. |
| P5 | Alerta de parceiro vencendo 30 dias antes (`alerta.parceria_vence_dias`): faixa na área Benefícios do painel (E64). | R11 (o Figma mostra “18 dias” como exemplo). |
| P6 | Os contadores “[nº] rodoviários no canal” e similares são manuais, em Configurações › Site. | Não há integração com WhatsApp ou Instagram. |
| P7 | Exportar a Atividade também gera um registro na própria Atividade. | Coerente com a RN38 (R13). |
| P8 | Horário de “fim do dia” = 23h59 America/Bahia. | Texto da tela 244:37671 e ponto pendente da RN30. |
| P9 | Faltas contam pelo mês do calendário; o limite de 1 agendamento ativo vale por pessoa. | Premissas já adotadas na RN25 e na RN31. |
| P10 | Programa ao vivo (canal, dias, horário) editável por ADM e COM, na área Rádio Chofer. | Tela 166:17373. |
| P11 | Cancelar convite pendente: ação “Cancelar convite” no menu da pessoa (ADM), com confirmação no padrão. | Lacuna do Figma, resolvida pelo padrão do E23. |

---

## 11. Notas técnicas para os tickets

- **T1 · Auditoria.** Grave a Atividade na mesma transação da ação. Use uma função `registrarAtividade()` única. Bloqueie UPDATE e DELETE com trigger. O usuário do app no banco também não tem essas permissões, nem é administrador (E94).
- **T2 · Permissões.** Faça uma camada `pode(pessoa, acao, recurso)` usada pelas *server actions* e pelas rotas, com testes por perfil (§4). O menu usa a mesma função.
- **T3 · Avisos em massa.** `AvisoAssociado` com `para = todos` + `LeituraAviso`. O contador do sino é igual aos avisos dos últimos 90 dias menos os lidos.
- **T4 · Parâmetros.** Guarde os valores das tabelas de parâmetros (`regras-de-negocio.md` §3) numa tabela `Parametro`, lida com cache. Só o ADM altera, e pelo banco; não há tela nesta versão.
- **T5 · API simulada.** Implemente a interface `ApiSindicato` com duas versões, real e falsa. Os dados de exemplo são os do Figma (José Carlos, Marta, dependentes). A homologação usa a falsa até D1.
- **T6 · Ordem sugerida da Fase 1:**
  1. base: projeto, tokens, Docker (dev com Postgres, Mailpit e MinIO, E32 e E34), CI e auditoria; primeiro administrador por comando (E33);
  2. acesso da equipe e permissões;
  3. Mídia;
  4. Conteúdos e editor;
  5. documentos;
  6. comunicados;
  7. site público;
  8. Rádio, Home e Benefícios;
  9. Configurações e Equipe;
  10. tarefas;
  11. SEO e redirecionamentos;
  12. backup e deploy.
