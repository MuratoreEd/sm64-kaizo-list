-- Games (docs/GAMES.md): rewards (coins and season points), badges, and the daily and weekly stars.
-- submissions.event_id marks a submission that counts for one of those stars.
CREATE TABLE `badges` (
	`user_id` integer NOT NULL,
	`key` text NOT NULL,
	`season` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	PRIMARY KEY(`user_id`, `key`, `season`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `badges_season_idx` ON `badges` (`season`);--> statement-breakpoint
CREATE TABLE `rewards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`coins` integer DEFAULT 0 NOT NULL,
	`points` integer DEFAULT 0 NOT NULL,
	`season` text NOT NULL,
	`record_id` integer,
	`submission_id` integer,
	`note` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`submission_id`) REFERENCES `submissions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rewards_user_key_uq` ON `rewards` (`user_id`,`key`);--> statement-breakpoint
CREATE INDEX `rewards_season_idx` ON `rewards` (`season`);--> statement-breakpoint
CREATE INDEX `rewards_record_idx` ON `rewards` (`record_id`);--> statement-breakpoint
CREATE INDEX `rewards_submission_idx` ON `rewards` (`submission_id`);--> statement-breakpoint
CREATE TABLE `star_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`slot` text DEFAULT '' NOT NULL,
	`star_id` integer NOT NULL,
	`tier` integer NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`picked_by` integer,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`picked_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `star_events_slot_uq` ON `star_events` (`kind`,`slot`,`starts_at`);--> statement-breakpoint
CREATE INDEX `star_events_starts_idx` ON `star_events` (`starts_at`);--> statement-breakpoint
ALTER TABLE `submissions` ADD `event_id` integer REFERENCES star_events(id);--> statement-breakpoint
CREATE INDEX `submissions_event_idx` ON `submissions` (`event_id`);