ALTER TABLE "midia" ADD COLUMN "pdf_de_documento" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Os PDFs que os documentos já usam vieram do editor de documento (E95).
UPDATE "midia" SET "pdf_de_documento" = true WHERE "id" IN (SELECT "pdf_midia_id" FROM "documento" WHERE "pdf_midia_id" IS NOT NULL);
