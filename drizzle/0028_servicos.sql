-- Cadastro de serviços do sindicato na Fase 1 (E66, #81): serviço, faixas por dia e responsáveis.
CREATE TABLE "servico" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"icone" text NOT NULL,
	"duracao_min" integer NOT NULL,
	"capacidade" integer DEFAULT 1 NOT NULL,
	"limite_mensal" integer,
	"local" text,
	"aberto_no_site" boolean DEFAULT false NOT NULL,
	"indisponivel" boolean DEFAULT false NOT NULL,
	"criado_por" uuid NOT NULL,
	"atualizado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "servico_nome_ate_80" CHECK (char_length(btrim("servico"."nome")) BETWEEN 1 AND 80),
	CONSTRAINT "servico_descricao_ate_500" CHECK ("servico"."descricao" IS NULL OR char_length("servico"."descricao") <= 500),
	CONSTRAINT "servico_local_ate_120" CHECK ("servico"."local" IS NULL OR char_length("servico"."local") <= 120),
	CONSTRAINT "servico_duracao_5_a_480" CHECK ("servico"."duracao_min" BETWEEN 5 AND 480),
	CONSTRAINT "servico_capacidade_1_a_50" CHECK ("servico"."capacidade" BETWEEN 1 AND 50),
	CONSTRAINT "servico_limite_1_a_31" CHECK ("servico"."limite_mensal" IS NULL OR "servico"."limite_mensal" BETWEEN 1 AND 31)
);
--> statement-breakpoint
CREATE TABLE "servico_horario" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"servico_id" uuid NOT NULL,
	"dia_semana" smallint NOT NULL,
	"inicio" time NOT NULL,
	"fim" time NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "servico_horario_dia_0_a_6" CHECK ("servico_horario"."dia_semana" BETWEEN 0 AND 6),
	CONSTRAINT "servico_horario_fim_depois_do_inicio" CHECK ("servico_horario"."fim" > "servico_horario"."inicio")
);
--> statement-breakpoint
CREATE TABLE "servico_responsavel" (
	"servico_id" uuid NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "servico_responsavel_servico_id_pessoa_id_pk" PRIMARY KEY("servico_id","pessoa_id")
);
--> statement-breakpoint
ALTER TABLE "destaque_home" ADD COLUMN "servico_id" uuid;--> statement-breakpoint
ALTER TABLE "servico" ADD CONSTRAINT "servico_criado_por_pessoa_equipe_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico" ADD CONSTRAINT "servico_atualizado_por_pessoa_equipe_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico_horario" ADD CONSTRAINT "servico_horario_servico_id_servico_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servico"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico_responsavel" ADD CONSTRAINT "servico_responsavel_servico_id_servico_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servico"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico_responsavel" ADD CONSTRAINT "servico_responsavel_pessoa_id_pessoa_equipe_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoa_equipe"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "servico_aberto_no_site_index" ON "servico" USING btree ("aberto_no_site");--> statement-breakpoint
CREATE INDEX "servico_horario_servico_id_dia_semana_index" ON "servico_horario" USING btree ("servico_id","dia_semana");--> statement-breakpoint
CREATE INDEX "servico_responsavel_pessoa_id_index" ON "servico_responsavel" USING btree ("pessoa_id");--> statement-breakpoint
ALTER TABLE "destaque_home" ADD CONSTRAINT "destaque_home_servico_id_servico_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servico"("id") ON DELETE restrict ON UPDATE no action;