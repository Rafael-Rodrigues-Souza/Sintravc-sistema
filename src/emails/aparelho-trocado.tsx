import { Link } from "@react-email/components";

import { CaixaEmail, enderecoDoSite, MolduraEmail, NotaEmail, ParagrafoEmail, TituloEmail } from "./base";

/** M15 · Aparelho das duas etapas trocado pela própria pessoa (E98). */
export type DadosAparelhoTrocado = {
  email: string;
  /** "03/11/2026 · 10h12", no horário da Bahia (RNF06). */
  quando: string;
  /** "Navegador Chrome · Windows" (navegadorDe). */
  onde: string;
  urlSite: string;
};

export const ASSUNTO_APARELHO_TROCADO = "O aparelho das duas etapas da sua conta foi trocado";

export function AparelhoTrocado({ email, quando, onde, urlSite }: DadosAparelhoTrocado) {
  const esqueci = enderecoDoSite(urlSite, "/painel/entrar/esqueci");
  return (
    <MolduraEmail previa="O aparelho das duas etapas do painel do SINTRAVC foi trocado." urlSite={urlSite}>
      <TituloEmail>Seu aparelho das duas etapas foi trocado</TituloEmail>
      <ParagrafoEmail>
        O aplicativo autenticador de {email} passou para outro aparelho. O aparelho antigo e os códigos de recuperação
        antigos deixaram de valer, e as outras sessões abertas foram encerradas.
      </ParagrafoEmail>
      <CaixaEmail
        itens={[
          { etiqueta: "Quando", valor: quando },
          { etiqueta: "Onde", valor: onde },
        ]}
      />
      <NotaEmail>
        Não foi você? Peça agora uma nova senha em “Esqueci minha senha”: isso encerra todas as sessões abertas. Depois,
        fale com um administrador do painel para refazer as duas etapas.
      </NotaEmail>
      <NotaEmail ultimo>
        Esqueci minha senha: <Link href={esqueci}>{esqueci}</Link>
      </NotaEmail>
    </MolduraEmail>
  );
}
