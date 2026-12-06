-- Cópias WebP das imagens para o site (issue #77, E71). Vazia: só o original.
ALTER TABLE "midia" ADD COLUMN "variantes" integer[] DEFAULT '{}' NOT NULL;
