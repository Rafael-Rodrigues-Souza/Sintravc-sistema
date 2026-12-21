import { Lock } from "lucide-react";

/**
 * Regras fixas do sistema (RF55, C9; Figma 117:3030): só leitura, sem interruptores. Os números do
 * bloqueio vêm da tabela Parametro (RN05), que só a equipe técnica muda.
 */
export function AbaRegras({ tentativas, bloqueioMinutos }: { tentativas: number; bloqueioMinutos: number }) {
  const regras = [
    { titulo: "Verificação em duas etapas", texto: "Obrigatória para toda a equipe no login com senha, com aplicativo autenticador. Pelo Google, só os perfis de administração digitam o código." },
    { titulo: "Justificativa ao ocultar conteúdo", texto: "Quem tira um conteúdo do site explica o motivo, que fica registrado." },
    { titulo: "Confirmar documentos oficiais", texto: "Editais, acordos e convenções só vão ao ar em PDF, com a confirmação de que é a versão oficial e assinada." },
    {
      titulo: "Bloqueio por tentativas",
      texto: `Depois de ${tentativas} tentativas erradas de entrar, a conta fica bloqueada por ${bloqueioMinutos} minutos e o administrador é avisado.`,
    },
  ];
  return (
    <section aria-labelledby="regras-titulo" className="flex max-w-[720px] flex-col gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-5 lg:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="regras-titulo" className="texto-titulo-card text-texto-primario">
          Regras fixas do sistema
        </h2>
        <p className="texto-pequeno text-texto-secundario">Valem sempre e não podem ser desligadas pelo painel.</p>
      </div>
      <ul className="flex flex-col">
        {regras.map((r) => (
          <li key={r.titulo} className="flex items-start gap-4 border-t border-borda-padrao py-4 first:border-t-0 first:pt-1 last:pb-0">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="texto-corpo-destaque text-texto-primario">{r.titulo}</p>
              <p className="texto-pequeno text-texto-secundario">{r.texto}</p>
            </div>
            <Lock aria-label="Fixa" role="img" className="mt-0.5 size-5 shrink-0 text-texto-terciario" />
          </li>
        ))}
      </ul>
    </section>
  );
}
