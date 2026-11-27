-- Chamada da Home para um serviço do sindicato ou um parceiro (E64, #19).
ALTER TYPE "public"."destino_chamada" ADD VALUE 'servico';--> statement-breakpoint
ALTER TYPE "public"."destino_chamada" ADD VALUE 'parceiro';--> statement-breakpoint
ALTER TABLE "destaque_home" ADD COLUMN "servico_slug" text;--> statement-breakpoint
ALTER TABLE "destaque_home" ADD COLUMN "parceiro_id" uuid;--> statement-breakpoint
ALTER TABLE "destaque_home" ADD CONSTRAINT "destaque_home_parceiro_id_parceiro_id_fk" FOREIGN KEY ("parceiro_id") REFERENCES "public"."parceiro"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destaque_home" ADD CONSTRAINT "destaque_home_alvo_do_destino" CHECK ((coalesce("destaque_home"."destino"::text, '') = 'servico') = ("destaque_home"."servico_slug" IS NOT NULL)
        AND (coalesce("destaque_home"."destino"::text, '') = 'parceiro') = ("destaque_home"."parceiro_id" IS NOT NULL));