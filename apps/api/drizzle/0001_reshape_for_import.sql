-- Reshape the schema for the real data import. Only placeholder seed data existed before this,
-- so the tables are dropped and recreated instead of altered.
DROP TABLE IF EXISTS `records`;
--> statement-breakpoint
DROP TABLE IF EXISTS `player_aliases`;
--> statement-breakpoint
DROP TABLE IF EXISTS `player_identities`;
--> statement-breakpoint
DROP TABLE IF EXISTS `stars`;
--> statement-breakpoint
DROP TABLE IF EXISTS `players`;
--> statement-breakpoint
DROP TABLE IF EXISTS `hacks`;
--> statement-breakpoint
CREATE TABLE `hacks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`abbreviation` text NOT NULL,
	`name` text,
	`creators` text,
	`url` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hacks_abbreviation_unique` ON `hacks` (`abbreviation`);--> statement-breakpoint
CREATE TABLE `player_aliases` (
	`player_id` integer NOT NULL,
	`alias` text NOT NULL,
	PRIMARY KEY(`player_id`, `alias`),
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `alias_idx` ON `player_aliases` (`alias`);--> statement-breakpoint
CREATE TABLE `player_identities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player_id` integer NOT NULL,
	`provider` text NOT NULL,
	`provider_user_id` text NOT NULL,
	`provider_username` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identity_provider_user_uq` ON `player_identities` (`provider`,`provider_user_id`);--> statement-breakpoint
CREATE INDEX `identity_player_idx` ON `player_identities` (`player_id`);--> statement-breakpoint
CREATE TABLE `players` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`display_name` text NOT NULL,
	`country` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `players_slug_unique` ON `players` (`slug`);--> statement-breakpoint
CREATE TABLE `records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`star_id` integer NOT NULL,
	`player_id` integer NOT NULL,
	`video_url` text,
	`completion_order` integer,
	`achieved_at` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`verified_by` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`verified_by`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `records_star_idx` ON `records` (`star_id`,`status`);--> statement-breakpoint
CREATE INDEX `records_player_idx` ON `records` (`player_id`,`status`);--> statement-breakpoint
CREATE TABLE `star_hacks` (
	`star_id` integer NOT NULL,
	`hack_id` integer NOT NULL,
	PRIMARY KEY(`star_id`, `hack_id`),
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`hack_id`) REFERENCES `hacks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `stars` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`stage` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`tier` real,
	`description` text,
	`video_url` text,
	`source_url` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stars_slug_unique` ON `stars` (`slug`);--> statement-breakpoint
CREATE INDEX `stars_position_idx` ON `stars` (`position`);