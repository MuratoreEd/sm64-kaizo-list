ALTER TABLE `players` ADD `banned_at` text;--> statement-breakpoint
ALTER TABLE `players` ADD `ban_reason` text;--> statement-breakpoint
ALTER TABLE `players` ADD `banned_by` integer REFERENCES users(id) ON DELETE set null;