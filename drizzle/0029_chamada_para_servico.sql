-- A Chamada aponta para o serviço do cadastro, não mais para o slug fixo (E66, #81).
-- Ainda não há produção: as Chamadas que apontavam para um serviço passam para o destino Benefícios.
ALTER TABLE "destaque_home" DROP CONSTRAINT "destaque_home_alvo_do_destino";--> statement-breakpoint
UPDATE "destaque_home" SET "destino" = 'beneficios', "servico_slug" = NULL WHERE "destino" = 'servico';--> statement-breakpoint
ALTER TABLE "destaque_home" DROP COLUMN "servico_slug";--> statement-breakpoint
ALTER TABLE "destaque_home" ADD CONSTRAINT "destaque_home_alvo_do_destino" CHECK ((coalesce("destaque_home"."destino"::text, '') = 'servico') = ("destaque_home"."servico_id" IS NOT NULL)
        AND (coalesce("destaque_home"."destino"::text, '') = 'parceiro') = ("destaque_home"."parceiro_id" IS NOT NULL));