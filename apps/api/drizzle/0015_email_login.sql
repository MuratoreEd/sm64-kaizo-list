ALTER TABLE `auth_states` ADD `email` text;--> statement-breakpoint
ALTER TABLE `auth_states` ADD `data` text;--> statement-breakpoint
ALTER TABLE `auth_states` ADD `created_at` text;--> statement-breakpoint
CREATE INDEX `auth_states_email_idx` ON `auth_states` (`email`);--> statement-breakpoint
ALTER TABLE `user_identities` ADD `password_hash` text;