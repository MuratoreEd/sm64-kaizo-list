-- Tier redesign (docs/TIER_SYSTEM.md): whole-number tiers from 1 up, tier votes, no list positions.
-- Hand-written so no table is rebuilt: rebuilding `stars` would cascade-delete its clears.
--
-- Each old half-step becomes one tier: newTier = round(2 × oldTier) − 1, at least 1.
-- Old 1.0 → 1 (the floor covers old 0.75–1.24), old 6.0 → 11, old 11.5 → 22.
ALTER TABLE `stars` ADD `tier_new` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
UPDATE `stars` SET `tier_new` = max(1, CAST(round(2 * `tier`) AS integer) - 1) WHERE `tier` IS NOT NULL;
--> statement-breakpoint
ALTER TABLE `stars` DROP COLUMN `tier`;
--> statement-breakpoint
ALTER TABLE `stars` RENAME COLUMN `tier_new` TO `tier`;
--> statement-breakpoint
CREATE INDEX `stars_tier_idx` ON `stars` (`tier`);
--> statement-breakpoint
-- Order inside a tier is neutral now (fewest clears first, then stage and name), so position and
-- the manual tie-breaker go.
DROP INDEX IF EXISTS `stars_position_idx`;
--> statement-breakpoint
ALTER TABLE `stars` DROP COLUMN `position`;
--> statement-breakpoint
ALTER TABLE `stars` DROP COLUMN `sort_key`;
--> statement-breakpoint
ALTER TABLE `stars` ADD `tier_locked` integer DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE `stars` ADD `is_anchor` integer DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE `tier_votes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`star_id` integer NOT NULL,
	`lower_star_id` integer,
	`upper_star_id` integer,
	`picked_tier` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`lower_star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`upper_star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tier_votes_user_star_uq` ON `tier_votes` (`user_id`,`star_id`);
--> statement-breakpoint
CREATE INDEX `tier_votes_star_idx` ON `tier_votes` (`star_id`);
--> statement-breakpoint
ALTER TABLE `submissions` ADD `vote` text;
--> statement-breakpoint
-- Pending new-star proposals carried a decimal tier guess; put it on the new scale too.
UPDATE `submissions` SET `new_star` = json_set(`new_star`, '$.tier', max(1, CAST(round(2 * json_extract(`new_star`, '$.tier')) AS integer) - 1))
WHERE `new_star` IS NOT NULL AND `status` = 'pending';
--> statement-breakpoint
-- The three list sections become one list: it keeps the Main list's header picture.
UPDATE `site_headers` SET `slot` = 'list' WHERE `slot` = 'list.main';
