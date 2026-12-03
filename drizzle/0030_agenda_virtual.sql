-- Agenda virtual da equipe na Fase 1 (E67, #82): pessoas atendidas (sem CPF), agendamentos e o filtro da agenda.
CREATE TYPE "public"."estado_agendamento" AS ENUM('confirmado', 'concluido', 'faltou', 'cancelado', 'pendente_registro');--> statement-breakpoint
CREATE TYPE "public"."origem_agendamento" AS ENUM('site', 'balcao', 'telefone');--> statement-breakpoint
CREATE TABLE "agendamento" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"servico_id" uuid NOT NULL,
	"pessoa_atendida_id" uuid NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"estado" "estado_agendamento" DEFAULT 'confirmado' NOT NULL,
	"origem" "origem_agendamento" NOT NULL,
	"criado_por" uuid,
	"excecao_limite" boolean DEFAULT false NOT NULL,
	"motivo_excecao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agendamento_fim_depois_do_inicio" CHECK ("agendamento"."fim" > "agendamento"."inicio"),
	CONSTRAINT "agendamento_excecao_com_motivo" CHECK (("agendamento"."excecao_limite" AND char_length(btrim(coalesce("agendamento"."motivo_excecao", ''))) BETWEEN 1 AND 500) OR (NOT "agendamento"."excecao_limite" AND "agendamento"."motivo_excecao" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "pessoa_atendida" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"nome" text NOT NULL,
	"nome_busca" text NOT NULL,
	"celular" text,
	"empresa" text,
	"matricula" text,
	"titular_id" uuid,
	"parentesco" text,
	"associado_id" uuid,
	"criado_por" uuid NOT NULL,
	"atualizado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pessoa_atendida_nome_ate_120" CHECK (char_length(btrim("pessoa_atendida"."nome")) BETWEEN 1 AND 120),
	CONSTRAINT "pessoa_atendida_celular_digitos" CHECK ("pessoa_atendida"."celular" IS NULL OR "pessoa_atendida"."celular" ~ '^[0-9]{10,11}$'),
	CONSTRAINT "pessoa_atendida_empresa_ate_120" CHECK ("pessoa_atendida"."empresa" IS NULL OR char_length("pessoa_atendida"."empresa") <= 120),
	CONSTRAINT "pessoa_atendida_matricula_ate_30" CHECK ("pessoa_atendida"."matricula" IS NULL OR char_length("pessoa_atendida"."matricula") <= 30),
	CONSTRAINT "pessoa_atendida_parentesco_ate_40" CHECK ("pessoa_atendida"."parentesco" IS NULL OR char_length("pessoa_atendida"."parentesco") <= 40),
	CONSTRAINT "pessoa_atendida_titular_e_parentesco_juntos" CHECK (("pessoa_atendida"."titular_id" IS NULL) = ("pessoa_atendida"."parentesco" IS NULL)),
	CONSTRAINT "pessoa_atendida_titular_com_celular" CHECK ("pessoa_atendida"."titular_id" IS NOT NULL OR "pessoa_atendida"."celular" IS NOT NULL),
	CONSTRAINT "pessoa_atendida_nao_e_titular_de_si" CHECK ("pessoa_atendida"."titular_id" IS NULL OR "pessoa_atendida"."titular_id" <> "pessoa_atendida"."id")
);
--> statement-breakpoint
ALTER TABLE "pessoa_equipe" ADD COLUMN "filtro_agenda" jsonb;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_servico_id_servico_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servico"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_pessoa_atendida_id_pessoa_atendida_id_fk" FOREIGN KEY ("pessoa_atendida_id") REFERENCES "public"."pessoa_atendida"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_criado_por_pessoa_equipe_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pessoa_atendida" ADD CONSTRAINT "pessoa_atendida_titular_id_pessoa_atendida_id_fk" FOREIGN KEY ("titular_id") REFERENCES "public"."pessoa_atendida"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pessoa_atendida" ADD CONSTRAINT "pessoa_atendida_criado_por_pessoa_equipe_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pessoa_atendida" ADD CONSTRAINT "pessoa_atendida_atualizado_por_pessoa_equipe_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agendamento_servico_id_inicio_index" ON "agendamento" USING btree ("servico_id","inicio");--> statement-breakpoint
CREATE INDEX "agendamento_pessoa_atendida_id_servico_id_estado_index" ON "agendamento" USING btree ("pessoa_atendida_id","servico_id","estado");--> statement-breakpoint
CREATE INDEX "agendamento_inicio_index" ON "agendamento" USING btree ("inicio");--> statement-breakpoint
CREATE INDEX "pessoa_atendida_titular_id_index" ON "pessoa_atendida" USING btree ("titular_id");--> statement-breakpoint
CREATE INDEX "pessoa_atendida_celular_index" ON "pessoa_atendida" USING btree ("celular");--> statement-breakpoint
CREATE UNIQUE INDEX "pessoa_atendida_matricula_do_titular" ON "pessoa_atendida" USING btree ("matricula") WHERE "pessoa_atendida"."titular_id" IS NULL AND "pessoa_atendida"."matricula" IS NOT NULL;