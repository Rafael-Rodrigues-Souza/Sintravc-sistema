/** O erro de um campo, ligado a ele por `aria-describedby` (Alerta 2.0, E23). Sem mensagem, não mostra nada. */
export function MensagemDoCampo({ id, mensagem }: { id: string; mensagem?: string }) {
  if (!mensagem) return null;
  return (
    <p id={id} className="texto-pequeno text-status-perigo-texto">
      {mensagem}
    </p>
  );
}
