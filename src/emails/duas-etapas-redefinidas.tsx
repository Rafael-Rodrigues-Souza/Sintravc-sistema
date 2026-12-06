import { CaixaEmail, MolduraEmail, NotaEmail, ParagrafoEmail, TituloEmail } from "./base";

/** M05 · Duas etapas redefinidas (N6, Figma 295:43897; RN49, E21, CA-US43.1). */
export type DadosDuasEtapasRedefinidas = {
  email: string;
  /** Quem redefiniu: "Mariana Souza (Administrador geral)". */
  quem: string;
  /** "03/11/2026 · 09h20", no horário da Bahia (RNF06). */
  quando: string;
  motivo: string;
  urlSite: string;
};

export const ASSUNTO_DUAS_ETAPAS_REDEFINIDAS = "A verificação em duas etapas da sua conta foi redefinida";

export function DuasEtapasRedefinidas({ email, quem, quando, motivo, urlSite }: DadosDuasEtapasRedefinidas) {
  return (
    <MolduraEmail previa="A verificação em duas etapas do painel do SINTRAVC foi redefinida." urlSite={urlSite}>
      <TituloEmail>Suas duas etapas foram redefinidas</TituloEmail>
      <ParagrafoEmail>
        {quem} redefiniu a verificação em duas etapas de {email}. Os códigos de recuperação antigos deixaram de valer.
      </ParagrafoEmail>
      <CaixaEmail
        itens={[
          { etiqueta: "Quando", valor: quando },
          { etiqueta: "Motivo", valor: motivo },
        ]}
      />
      <NotaEmail ultimo>
        No próximo acesso, entre com e-mail e senha e leia o novo QR code no aplicativo autenticador. Não pediu isso? Fale
        com o administrador geral.
      </NotaEmail>
    </MolduraEmail>
  );
}
