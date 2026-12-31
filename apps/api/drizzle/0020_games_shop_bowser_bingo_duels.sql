CREATE TABLE `bingo_cards` (
	`month` text NOT NULL,
	`level` text NOT NULL,
	`squares` text NOT NULL,
	PRIMARY KEY(`month`, `level`)
);
--> statement-breakpoint
CREATE TABLE `boss_fights` (
	`month` text PRIMARY KEY NOT NULL,
	`hp` integer NOT NULL,
	`defeated_at` text
);
--> statement-breakpoint
CREATE TABLE `duel_picks` (
	`duel_id` integer NOT NULL,
	`round` integer NOT NULL,
	`for_user_id` integer NOT NULL,
	`star_id` integer,
	`picked_by_site` integer DEFAULT false NOT NULL,
	`result` text,
	`submission_id` integer,
	`created_at` text NOT NULL,
	PRIMARY KEY(`duel_id`, `round`, `for_user_id`),
	FOREIGN KEY (`duel_id`) REFERENCES `duels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`for_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`submission_id`) REFERENCES `submissions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `duels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`challenger_id` integer NOT NULL,
	`opponent_id` integer NOT NULL,
	`status` text DEFAULT 'challenged' NOT NULL,
	`tier_min` integer NOT NULL,
	`tier_max` integer NOT NULL,
	`letters` integer NOT NULL,
	`round_days` integer NOT NULL,
	`round` integer DEFAULT 0 NOT NULL,
	`pick_by` text,
	`play_by` text,
	`winner_id` integer,
	`created_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`challenger_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`opponent_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`winner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `duels_challenger_idx` ON `duels` (`challenger_id`);--> statement-breakpoint
CREATE INDEX `duels_opponent_idx` ON `duels` (`opponent_id`);--> statement-breakpoint
CREATE INDEX `duels_status_idx` ON `duels` (`status`);--> statement-breakpoint
CREATE TABLE `user_looks` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`cap` text,
	`title` text,
	`title_set_at` text,
	`title_blocked` integer DEFAULT false NOT NULL,
	`backdrop_image_id` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`backdrop_image_id`) REFERENCES `images`(`id`) ON UPDATE no action ON DELETE set null
);
