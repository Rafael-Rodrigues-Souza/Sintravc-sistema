import { toast } from "sonner";

/**
 * Restaurar uma versão cuja categoria foi excluída ou não tem mais este lugar marcado (E72): a versão
 * volta sem categoria. Um aviso só para a notícia e o documento; fica até a pessoa fechar.
 */
const AVISO_CATEGORIA_INDISPONIVEL = "A categoria desta versão não está mais disponível aqui. Escolha uma antes de publicar.";

export const avisarCategoriaIndisponivel = () => toast.warning(AVISO_CATEGORIA_INDISPONIVEL, { duration: Infinity, closeButton: true });
