-- Full-hack submissions: submissions.hack_clear holds the run's videos and per-star links, and
-- hack_spot_checks holds the stars each user was last asked to link per hack (re-picked on every page load).
CREATE TABLE `hack_spot_checks` (
	`user_id` integer NOT NULL,
	`hack_id` integer NOT NULL,
	`star_ids` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	PRIMARY KEY(`user_id`, `hack_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`hack_id`) REFERENCES `hacks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `submissions` ADD `hack_clear` text;