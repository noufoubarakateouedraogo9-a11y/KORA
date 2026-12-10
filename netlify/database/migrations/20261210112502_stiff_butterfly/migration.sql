DROP INDEX "ambassadors_primary_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "ambassadors_primary_unique" ON "ambassadors" ("is_primary") WHERE "is_primary" = true;