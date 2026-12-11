import { NOME_DO_PERFIL, type Perfil } from "@/lib/permissoes";
import { cn } from "@/lib/utils";

/** A pessoa logada, como o menu da conta a mostra (E78). */
export type PessoaDaConta = { id: string; nome: string; perfil: Perfil; foto: string | null };

export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? (partes.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

const TAMANHO_DO_AVATAR = {
  cartao: "size-[38px] texto-titulo-card-pequeno",
  topo: "size-10 texto-titulo-card-pequeno",
  grande: "size-24 texto-titulo-card",
} as const;

/** A foto da pessoa ou, sem foto, as iniciais no círculo amarelo. O nome fica sempre ao lado (ou no rótulo do botão). */
export function AvatarDaPessoa({
  pessoa,
  tamanho = "cartao",
  className,
}: {
  pessoa: Pick<PessoaDaConta, "nome" | "foto">;
  tamanho?: keyof typeof TAMANHO_DO_AVATAR;
  className?: string;
}) {
  const classe = cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full", TAMANHO_DO_AVATAR[tamanho], className);
  if (pessoa.foto) {
    return (
      <span className={cn(classe, "bg-fundo-superficie-alt")} data-avatar="foto">
        {/* eslint-disable-next-line @next/next/no-img-element -- foto privada, servida pela rota do painel (E78) */}
        <img src={pessoa.foto} alt="" className="size-full object-cover" />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(classe, "bg-destaque-amarelo text-destaque-marinho-fixo")} data-avatar="iniciais">
      {iniciais(pessoa.nome)}
    </span>
  );
}

/**
 * Avatar, nome e perfil: o mesmo no cartão do menu lateral (sobre o fundo escuro), na folha “Sua conta”
 * e no “Mais”. Quem usa põe a moldura (botão ou caixa). Nome e perfil quebram a linha em vez de cortar (E48).
 */
export function CartaoDaPessoa({ pessoa, sobreEscuro = false }: { pessoa: PessoaDaConta; sobreEscuro?: boolean }) {
  return (
    <>
      <AvatarDaPessoa pessoa={pessoa} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("wrap-break-word texto-titulo-card-pequeno", sobreEscuro ? "text-texto-invertido" : "text-texto-primario")}>{pessoa.nome}</span>
        <span className={cn("wrap-break-word texto-pequeno", sobreEscuro ? "text-texto-invertido-sec" : "text-texto-secundario")}>
          {NOME_DO_PERFIL[pessoa.perfil]}
        </span>
      </span>
    </>
  );
}
