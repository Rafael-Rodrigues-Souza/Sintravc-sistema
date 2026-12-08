CREATE TABLE "registro_acesso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"ip" text,
	"navegador" text,
	"quando" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "registro_acesso" ADD CONSTRAINT "registro_acesso_pessoa_id_pessoa_equipe_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoa_equipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registro_acesso_quando_index" ON "registro_acesso" USING btree ("quando");