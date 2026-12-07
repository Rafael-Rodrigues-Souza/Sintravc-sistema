CREATE TABLE "redirecionamento_url" (
	"origem" text PRIMARY KEY NOT NULL,
	"destino" text NOT NULL,
	"codigo" smallint DEFAULT 301 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- O endereço (slug) nasce na primeira publicação e não muda mais (P2, E75): trocar ou apagar
-- quebraria os links compartilhados e o Google. Vale também para SQL direto.
CREATE FUNCTION conteudo_slug_fixo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O endereço (slug) de um conteúdo não muda depois de criado (E75).'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER conteudo_slug_fixo
  BEFORE UPDATE OF slug ON conteudo
  FOR EACH ROW
  WHEN (OLD.slug IS NOT NULL AND NEW.slug IS DISTINCT FROM OLD.slug)
  EXECUTE FUNCTION conteudo_slug_fixo();
