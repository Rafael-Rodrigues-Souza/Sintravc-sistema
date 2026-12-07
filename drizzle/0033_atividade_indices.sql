CREATE INDEX "atividade_quando_id_idx" ON "atividade" USING btree ("quando" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "atividade_ator_quando_idx" ON "atividade" USING btree ("ator_id","quando" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "atividade_area_quando_idx" ON "atividade" USING btree ("area","quando" DESC NULLS LAST);