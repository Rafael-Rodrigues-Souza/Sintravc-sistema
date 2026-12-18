import "./carregar-env";

import { randomUUID } from "node:crypto";

import { and, eq, inArray, like } from "drizzle-orm";
import sharp from "sharp";

import { urlPublica } from "@/lib/armazenamento";
import { noticiaVazia, type DadosNoticia } from "@/lib/conteudos/dados";
import { publicarNoticia } from "@/lib/conteudos/publicar";
import { salvarRascunhoNoticia } from "@/lib/conteudos/salvar";
import { banco, fecharBanco } from "@/lib/db";
import { categoria, conteudo, pessoaEquipe } from "@/lib/db/schema";
import { lerEnvArmazenamento } from "@/lib/env";
import { enviarMidia } from "@/lib/midia/enviar";
import { registrarVisualizacao } from "@/lib/noticias-do-site/consultas";
import type { QuemDaEquipe } from "@/lib/permissoes";
import { filaEmMemoria } from "@/lib/tarefas/fila";

// SÓ PARA DESENVOLVIMENTO. Publica notícias de exemplo, marcadas com “[Exemplo]” na manchete, para
// ver as páginas Notícias e Notícia aberta (#15) com conteúdo: com e sem capa, várias categorias,
// datas diferentes e algumas visualizações nas Mais lidas. Os textos são de mentira, de propósito.
//
// Uso: pnpm dev:noticias-exemplo
const QUANTAS = 14;
const TITULO_COM_FOTOS = "[Exemplo] Notícia com fotos no corpo para medir a página";
const CORES = ["#02488d", "#021f4b", "#a1020a", "#5c4a00", "#1f6f43", "#4a5361"];

async function capaDeExemplo(quem: QuemDaEquipe, n: number) {
  const cor = CORES[n % CORES.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">
    <rect width="1600" height="900" fill="${cor}"/>
    <circle cx="1300" cy="200" r="320" fill="#ffffff" fill-opacity="0.08"/>
    <text x="80" y="820" font-family="Arial" font-size="64" fill="#ffffff" fill-opacity="0.8">Imagem de exemplo ${n + 1}</text>
  </svg>`;
  const bytes = await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
  return enviarMidia({ bytes: new Uint8Array(bytes), nome: `exemplo-${n + 1}.jpg` }, { quem });
}

/**
 * Foto de exemplo que pesa como foto de verdade (#101): ruído em baixa resolução ampliado para 2400 × 1600, que
 * comprime como uma foto (a cópia WebP de 1600 px fica perto de 150 KB). Gerada aqui, sem arquivo de terceiros.
 */
async function fotoDeExemplo(quem: QuemDaEquipe, nome: string, texto: string) {
  const ruido = await sharp({
    create: { width: 130, height: 87, channels: 3, background: { r: 90, g: 110, b: 130 }, noise: { type: "gaussian", mean: 120, sigma: 36 } },
  })
    .png()
    .toBuffer();
  const rotulo = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1600"><text x="96" y="1500" font-family="Arial" font-size="88" fill="#ffffff" fill-opacity="0.85">${texto}</text></svg>`,
  );
  const bytes = await sharp(ruido)
    .resize(2400, 1600, { kernel: "cubic" })
    .composite([{ input: rotulo }])
    .jpeg({ quality: 90 })
    .toBuffer();
  return enviarMidia({ bytes: new Uint8Array(bytes), nome }, { quem });
}

function paragrafo(texto: string) {
  return { type: "paragraph", content: [{ type: "text", text: texto }] };
}

/**
 * A notícia para medir a página com fotos (#101): capa e 2 fotos no corpo que pesam como fotos de verdade, uma
 * perto do começo e outra bem mais abaixo. Publicada com data antiga, para não mudar o topo das listas nem a Home.
 */
async function noticiaComFotos(quem: QuemDaEquipe, categoriaId: string, urlDoArquivo: (chave: string) => string) {
  const [capa, foto1, foto2] = [
    await fotoDeExemplo(quem, "exemplo-fotos-capa.jpg", "Capa de exemplo"),
    await fotoDeExemplo(quem, "exemplo-fotos-1.jpg", "Foto de exemplo 1"),
    await fotoDeExemplo(quem, "exemplo-fotos-2.jpg", "Foto de exemplo 2"),
  ];
  // O endereço vem da Mídia ao salvar (trocarEnderecosDasImagens): aqui basta o id.
  const imagem = (m: { id: string }, alt: string) => ({ type: "image", attrs: { midiaId: m.id, src: "", alt, title: "Legenda de exemplo." } });
  const dados: DadosNoticia = {
    ...noticiaVazia(),
    titulo: TITULO_COM_FOTOS,
    lide: "Lide de exemplo. Esta notícia tem fotos no corpo para medir o carregamento da página.",
    corpo: {
      type: "doc",
      content: [
        paragrafo("Primeiro parágrafo de exemplo. ".repeat(8).trim()),
        imagem(foto1, "Foto de exemplo 1, perto do começo do texto"),
        ...Array.from({ length: 8 }, (_, i) => paragrafo(`Parágrafo ${i + 2} de exemplo. `.repeat(12).trim())),
        imagem(foto2, "Foto de exemplo 2, mais abaixo no texto"),
        paragrafo("Último parágrafo de exemplo. ".repeat(8).trim()),
      ],
    },
    capaMidiaId: capa.id,
    capaAlt: "Capa de exemplo com textura",
    capaLegenda: "Legenda de exemplo. Foto: [crédito de exemplo]",
    assinatura: "Redação SINTRAVC",
    local: "Vitória da Conquista – BA",
    categoriaId,
    palavrasChave: ["exemplo"],
  };
  const salvo = await salvarRascunhoNoticia({ dados }, { quem, sessaoEdicao: randomUUID(), urlDoArquivo });
  if (salvo.tipo !== "salvo") throw new Error("Não consegui salvar a notícia de exemplo com fotos.");
  // Data fixa e antiga: a notícia fica no fim das listas, e a Home continua igual com ou sem ela.
  const agora = new Date("2026-01-01T12:00:00Z");
  await publicarNoticia({ id: salvo.id, revisaoBase: salvo.revisao }, { quem, fila: filaEmMemoria().fila, agora });
  console.log("Notícia de exemplo com fotos no corpo publicada. Abra http://localhost:3000/noticias e procure por “fotos no corpo”.");
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const exemplos = await banco()
    .select({ titulo: conteudo.titulo })
    .from(conteudo)
    .where(and(eq(conteudo.tipo, "noticia"), like(conteudo.titulo, "[Exemplo]%")));
  const jaTemAsNoticias = exemplos.some((e) => e.titulo !== TITULO_COM_FOTOS);
  const jaTemComFotos = exemplos.some((e) => e.titulo === TITULO_COM_FOTOS);
  if (jaTemAsNoticias && jaTemComFotos) throw new Error("Já há notícias de exemplo. Arquive-as no painel antes de criar de novo.");

  const [pessoa] = await banco()
    .select({ id: pessoaEquipe.id, perfil: pessoaEquipe.perfil })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.situacao, "ativa"), inArray(pessoaEquipe.perfil, ["ADM", "COM"])))
    .limit(1);
  if (!pessoa) throw new Error("Não há ADM nem COM ativos. Rode antes pnpm criar-admin ou pnpm dev:pessoas-teste.");
  const quem: QuemDaEquipe = { tipo: "equipe", id: pessoa.id, perfil: pessoa.perfil };

  const categorias = await banco().select({ id: categoria.id, nome: categoria.nome }).from(categoria).where(eq(categoria.escopos, ["noticias"]));
  const env = lerEnvArmazenamento();
  const urlDoArquivo = (chave: string) => urlPublica(chave, env);
  const ids: string[] = [];

  if (!jaTemAsNoticias) {
    for (let n = 0; n < QUANTAS; n++) {
      const comCapa = n % 3 !== 2;
      const capa = comCapa ? await capaDeExemplo(quem, n) : null;
      const cat = categorias[n % categorias.length]!;
      const dados: DadosNoticia = {
        ...noticiaVazia(),
        titulo: `[Exemplo] Notícia ${n + 1} de ${cat.nome.toLowerCase()} para ver a página`,
        linhaFina: n % 2 === 0 ? "Linha fina de exemplo, que resume a notícia em uma frase curta." : "",
        lide: "Lide de exemplo. Este texto é só para ver como a notícia aparece no site e não traz informação real.",
        corpo: {
          type: "doc",
          content: [
            paragrafo("Primeiro parágrafo de exemplo. ".repeat(8).trim()),
            { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Subtítulo de exemplo" }] },
            paragrafo("Segundo parágrafo de exemplo. ".repeat(10).trim()),
          ],
        },
        capaMidiaId: capa?.id ?? null,
        capaAlt: capa ? `Imagem de exemplo ${n + 1}` : "",
        capaLegenda: capa ? "Legenda de exemplo. Foto: [crédito de exemplo]" : "",
        assinatura: "Redação SINTRAVC",
        local: "Vitória da Conquista – BA",
        categoriaId: cat.id,
        palavrasChave: ["exemplo", cat.nome.toLowerCase()],
      };
      const salvo = await salvarRascunhoNoticia({ dados }, { quem, sessaoEdicao: randomUUID(), urlDoArquivo });
      if (salvo.tipo !== "salvo") throw new Error("Não consegui salvar a notícia de exemplo.");
      // Uma por dia, da mais antiga para a mais nova (a última fica como a mais recente).
      const agora = new Date(Date.now() - (QUANTAS - n) * 24 * 60 * 60 * 1000);
      await publicarNoticia({ id: salvo.id, revisaoBase: salvo.revisao }, { quem, fila: filaEmMemoria().fila, agora });
      ids.push(salvo.id);
    }

    // Algumas visualizações hoje, para as Mais lidas não serem só as mais recentes.
    for (const [i, vezes] of [
      [2, 9],
      [5, 6],
      [8, 3],
    ] as const) {
      for (let v = 0; v < vezes; v++) await registrarVisualizacao(ids[i]!);
    }
    console.log(`${QUANTAS} notícias de exemplo publicadas. Abra http://localhost:3000/noticias`);
  }
  if (!jaTemComFotos) await noticiaComFotos(quem, categorias[0]!.id, urlDoArquivo);
}

main()
  .catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(fecharBanco);
