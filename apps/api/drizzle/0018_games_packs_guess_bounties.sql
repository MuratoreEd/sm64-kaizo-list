CREATE TABLE `bounties` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`star_id` integer NOT NULL,
	`source` text NOT NULL,
	`pot` integer NOT NULL,
	`tier` integer NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`claimed_by` integer,
	`submission_id` integer,
	`closed_at` text,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`claimed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`submission_id`) REFERENCES `submissions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bounties_open_uq` ON `bounties` (`star_id`) WHERE closed_at is null;--> statement-breakpoint
CREATE INDEX `bounties_closed_idx` ON `bounties` (`closed_at`);--> statement-breakpoint
CREATE TABLE `guess_rounds` (
	`day` text NOT NULL,
	`round` integer NOT NULL,
	`star_id` integer NOT NULL,
	`tier` integer NOT NULL,
	`video_url` text NOT NULL,
	PRIMARY KEY(`day`, `round`),
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `guess_totals` (
	`day` text NOT NULL,
	`round` integer NOT NULL,
	`guess` integer NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`day`, `round`, `guess`)
);
--> statement-breakpoint
CREATE TABLE `guesses` (
	`user_id` integer NOT NULL,
	`day` text NOT NULL,
	`round` integer NOT NULL,
	`guess` integer NOT NULL,
	`score` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day`, `round`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `pack_reports` (
	`pack_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`reason` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	PRIMARY KEY(`pack_id`, `user_id`),
	FOREIGN KEY (`pack_id`) REFERENCES `star_packs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `star_pack_stars` (
	`pack_id` integer NOT NULL,
	`star_id` integer NOT NULL,
	`position` integer NOT NULL,
	`note` text,
	PRIMARY KEY(`pack_id`, `star_id`),
	FOREIGN KEY (`pack_id`) REFERENCES `star_packs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `star_pack_stars_star_idx` ON `star_pack_stars` (`star_id`);--> statement-breakpoint
CREATE TABLE `star_packs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`featured_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `star_packs_slug_unique` ON `star_packs` (`slug`);--> statement-breakpoint
CREATE INDEX `star_packs_user_idx` ON `star_packs` (`user_id`);--> statement-breakpoint
ALTER TABLE `rewards` ADD `bounty_id` integer;--> statement-breakpoint
CREATE INDEX `rewards_bounty_idx` ON `rewards` (`bounty_id`);