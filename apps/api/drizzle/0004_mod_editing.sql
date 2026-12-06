ALTER TABLE `audit_log` ADD `reverted_at` text;--> statement-breakpoint
ALTER TABLE `audit_log` ADD `reverted_by` integer REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `stars` ADD `sort_key` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `stars` ADD `archived_at` text;--> statement-breakpoint
-- Preserve the imported order: ties keep their current relative order.
UPDATE `stars` SET `sort_key` = `position`;
