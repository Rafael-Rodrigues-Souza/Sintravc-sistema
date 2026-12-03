-- Dia a dia da agenda (E68, #83): cancelamento, presença, remarcação, bloqueios, suspensão por faltas,
-- índice do histórico na Atividade e a chave que impede notificação repetida.
CREATE TYPE "public"."cancelado_por_tipo" AS ENUM('equipe', 'bloqueio', 'sistema', 'associado');--> statement-breakpoint
CREATE TABLE "bloqueio" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"de" date NOT NULL,
	"ate" date NOT NULL,
	"dia_inteiro" boolean NOT NULL,
	"faixa_inicio" time,
	"faixa_fim" time,
	"motivo" text NOT NULL,
	"criado_por" uuid NOT NULL,
	"removido_em" timestamp with time zone,
	"removido_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bloqueio_ate_depois_de_de" CHECK ("bloqueio"."ate" >= "bloqueio"."de"),
	CONSTRAINT "bloqueio_faixa" CHECK (("bloqueio"."dia_inteiro" AND "bloqueio"."faixa_inicio" IS NULL AND "bloqueio"."faixa_fim" IS NULL) OR (NOT "bloqueio"."dia_inteiro" AND "bloqueio"."faixa_inicio" IS NOT NULL AND "bloqueio"."faixa_fim" IS NOT NULL AND "bloqueio"."faixa_fim" > "bloqueio"."faixa_inicio")),
	CONSTRAINT "bloqueio_motivo_ate_500" CHECK (char_length(btrim("bloqueio"."motivo")) BETWEEN 1 AND 500),
	CONSTRAINT "bloqueio_removido_junto" CHECK (("bloqueio"."removido_em" IS NULL) = ("bloqueio"."removido_por" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "bloqueio_servico" (
	"bloqueio_id" uuid NOT NULL,
	"servico_id" uuid NOT NULL,
	CONSTRAINT "bloqueio_servico_bloqueio_id_servico_id_pk" PRIMARY KEY("bloqueio_id","servico_id")
);
--> statement-breakpoint
CREATE TABLE "remarcacao" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"agendamento_id" uuid NOT NULL,
	"inicio_anterior" timestamp with time zone NOT NULL,
	"inicio_novo" timestamp with time zone NOT NULL,
	"por_tipo" "cancelado_por_tipo" NOT NULL,
	"por_id" uuid,
	"motivo" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "remarcacao_motivo_ate_500" CHECK (char_length(btrim("remarcacao"."motivo")) BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "suspensao" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"pessoa_atendida_id" uuid NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"falta_agendamento_id" uuid NOT NULL,
	"encerrada_em" timestamp with time zone,
	"encerrada_por" uuid,
	"motivo_encerramento" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suspensao_fim_depois_do_inicio" CHECK ("suspensao"."fim" > "suspensao"."inicio")
);
--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "cancelado_por_tipo" "cancelado_por_tipo";--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "cancelado_por" uuid;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "cancelado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "motivo_cancelamento" text;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "mensagem_pessoa" text;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "presenca_por" uuid;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "presenca_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agendamento" ADD COLUMN "bloqueio_id" uuid;--> statement-breakpoint
ALTER TABLE "notificacao_equipe" ADD COLUMN "chave" text;--> statement-breakpoint
ALTER TABLE "bloqueio" ADD CONSTRAINT "bloqueio_criado_por_pessoa_equipe_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueio" ADD CONSTRAINT "bloqueio_removido_por_pessoa_equipe_id_fk" FOREIGN KEY ("removido_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueio_servico" ADD CONSTRAINT "bloqueio_servico_bloqueio_id_bloqueio_id_fk" FOREIGN KEY ("bloqueio_id") REFERENCES "public"."bloqueio"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueio_servico" ADD CONSTRAINT "bloqueio_servico_servico_id_servico_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servico"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remarcacao" ADD CONSTRAINT "remarcacao_agendamento_id_agendamento_id_fk" FOREIGN KEY ("agendamento_id") REFERENCES "public"."agendamento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remarcacao" ADD CONSTRAINT "remarcacao_por_id_pessoa_equipe_id_fk" FOREIGN KEY ("por_id") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suspensao" ADD CONSTRAINT "suspensao_pessoa_atendida_id_pessoa_atendida_id_fk" FOREIGN KEY ("pessoa_atendida_id") REFERENCES "public"."pessoa_atendida"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suspensao" ADD CONSTRAINT "suspensao_falta_agendamento_id_agendamento_id_fk" FOREIGN KEY ("falta_agendamento_id") REFERENCES "public"."agendamento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suspensao" ADD CONSTRAINT "suspensao_encerrada_por_pessoa_equipe_id_fk" FOREIGN KEY ("encerrada_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bloqueio_de_ate_index" ON "bloqueio" USING btree ("de","ate");--> statement-breakpoint
CREATE INDEX "bloqueio_servico_servico_id_index" ON "bloqueio_servico" USING btree ("servico_id");--> statement-breakpoint
CREATE INDEX "remarcacao_agendamento_id_index" ON "remarcacao" USING btree ("agendamento_id");--> statement-breakpoint
CREATE INDEX "suspensao_pessoa_atendida_id_fim_index" ON "suspensao" USING btree ("pessoa_atendida_id","fim");--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_cancelado_por_pessoa_equipe_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_presenca_por_pessoa_equipe_id_fk" FOREIGN KEY ("presenca_por") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_bloqueio_id_bloqueio_id_fk" FOREIGN KEY ("bloqueio_id") REFERENCES "public"."bloqueio"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agendamento_estado_fim_index" ON "agendamento" USING btree ("estado","fim");--> statement-breakpoint
CREATE INDEX "atividade_alvo_tipo_alvo_id_index" ON "atividade" USING btree ("alvo_tipo","alvo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notificacao_equipe_chave" ON "notificacao_equipe" USING btree ("chave") WHERE "notificacao_equipe"."chave" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_cancelado_com_tipo_e_motivo" CHECK (("agendamento"."estado" = 'cancelado') = ("agendamento"."cancelado_por_tipo" IS NOT NULL AND "agendamento"."cancelado_em" IS NOT NULL AND char_length(btrim(coalesce("agendamento"."motivo_cancelamento", ''))) BETWEEN 1 AND 500));--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_mensagem_ate_1000" CHECK ("agendamento"."mensagem_pessoa" IS NULL OR char_length("agendamento"."mensagem_pessoa") <= 1000);--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_presenca_junta" CHECK (("agendamento"."presenca_em" IS NULL) = ("agendamento"."presenca_por" IS NULL));