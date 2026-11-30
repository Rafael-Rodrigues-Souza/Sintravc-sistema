CREATE TYPE "public"."estado_parceiro" AS ENUM('rascunho', 'agendado', 'publicado', 'arquivado');--> statement-breakpoint
CREATE TYPE "public"."publico_parceiro" AS ENUM('associado', 'associado_dependentes');--> statement-breakpoint
CREATE TABLE "parceiro" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"logo_midia_id" uuid,
	"categoria_id" uuid,
	"desconto_pct" integer,
	"como_usar" text,
	"publico" "publico_parceiro" DEFAULT 'associado' NOT NULL,
	"comeca_em" timestamp with time zone,
	"vence_em" timestamp with time zone,
	"endereco_ou_site" text,
	"estado" "estado_parceiro" DEFAULT 'rascunho' NOT NULL,
	"ja_publicado" boolean DEFAULT false NOT NULL,
	"publicado_em" timestamp with time zone,
	"arquivado_em" timestamp with time zone,
	"criado_por" uuid NOT NULL,
	"atualizado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parceiro_nome_ate_80" CHECK (char_length(btrim("parceiro"."nome")) BETWEEN 1 AND 80),
	CONSTRAINT "parceiro_desconto_0_a_100" CHECK ("parceiro"."desconto_pct" IS NULL OR "parceiro"."desconto_pct" BETWEEN 0 AND 100),
	CONSTRAINT "parceiro_vence_depois_de_comecar" CHECK ("parceiro"."comeca_em" IS NULL OR "parceiro"."vence_em" IS NULL OR "parceiro"."vence_em" > "parceiro"."comeca_em"),
	CONSTRAINT "parceiro_completo_fora_do_rascunho" CHECK ("parceiro"."estado" = 'rascunho' OR ("parceiro"."logo_midia_id" IS NOT NULL AND "parceiro"."desconto_pct" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "parceiro" ADD CONSTRAINT "parceiro_logo_midia_id_midia_id_fk" FOREIGN KEY ("logo_midia_id") REFERENCES "public"."midia"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parceiro" ADD CONSTRAINT "parceiro_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parceiro" ADD CONSTRAINT "parceiro_criado_por_pessoa_equipe_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parceiro" ADD CONSTRAINT "parceiro_atualizado_por_pessoa_equipe_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parceiro_estado_vence_em_index" ON "parceiro" USING btree ("estado","vence_em");--> statement-breakpoint
-- Limites dos parceiros e o alerta de parceria vencendo (E64, #19).
INSERT INTO parametro (chave, valor, descricao, regra) VALUES
  ('beneficios.descricao_maximo', '120', 'Benefícios: caracteres da descrição curta do parceiro', 'E64'),
  ('beneficios.como_usar_maximo', '300', 'Benefícios: caracteres do “Como usar” do parceiro', 'E64'),
  ('beneficios.logo_maximo_bytes', '2097152', 'Benefícios: tamanho máximo do logo do parceiro (2 MB)', 'R7'),
  ('alerta.parceria_vence_dias', '30', 'Alerta de parceria vencendo (dias antes)', 'P5')
ON CONFLICT (chave) DO NOTHING;
