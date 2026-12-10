-- A clear can be submitted without a video, with an explanation instead: video_url becomes
-- nullable (a table rebuild in SQLite) and no_video_reason holds the explanation.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_submissions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`star_id` integer,
	`new_star` text,
	`new_player_name` text,
	`video_url` text,
	`no_video_reason` text,
	`achieved_at` text,
	`note` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`reason` text,
	`decided_by` integer,
	`decided_at` text,
	`vote` text,
	`record_id` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`star_id`) REFERENCES `stars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`record_id`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_submissions`("id", "user_id", "star_id", "new_star", "new_player_name", "video_url", "no_video_reason", "achieved_at", "note", "status", "reason", "decided_by", "decided_at", "vote", "record_id", "created_at") SELECT "id", "user_id", "star_id", "new_star", "new_player_name", "video_url", NULL, "achieved_at", "note", "status", "reason", "decided_by", "decided_at", "vote", "record_id", "created_at" FROM `submissions`;--> statement-breakpoint
DROP TABLE `submissions`;--> statement-breakpoint
ALTER TABLE `__new_submissions` RENAME TO `submissions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `submissions_status_idx` ON `submissions` (`status`);--> statement-breakpoint
CREATE INDEX `submissions_user_idx` ON `submissions` (`user_id`);--> statement-breakpoint
CREATE INDEX `submissions_star_idx` ON `submissions` (`star_id`);
