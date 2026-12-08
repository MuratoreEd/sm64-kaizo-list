CREATE TABLE `level_headers` (
	`level` text PRIMARY KEY NOT NULL,
	`image_id` integer NOT NULL,
	`focus_x` integer DEFAULT 50 NOT NULL,
	`focus_y` integer DEFAULT 50 NOT NULL,
	`updated_by` integer,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`image_id`) REFERENCES `images`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
-- Carry each star's header over to its level. Where stars of one level had different pictures, the
-- most recently edited star's picture wins.
INSERT INTO `level_headers` (`level`, `image_id`, `focus_x`, `focus_y`)
SELECT `level`, `header_image_id`, `header_focus_x`, `header_focus_y` FROM (
	SELECT
		lower(trim(s.`stage`)) || '|' || coalesce((
			SELECT group_concat(`hack_id`, ',') FROM (SELECT `hack_id` FROM `star_hacks` WHERE `star_id` = s.`id` ORDER BY `hack_id`)
		), '') AS `level`,
		s.`header_image_id`, s.`header_focus_x`, s.`header_focus_y`,
		row_number() OVER (
			PARTITION BY lower(trim(s.`stage`)) || '|' || coalesce((
				SELECT group_concat(`hack_id`, ',') FROM (SELECT `hack_id` FROM `star_hacks` WHERE `star_id` = s.`id` ORDER BY `hack_id`)
			), '')
			ORDER BY s.`updated_at` DESC, s.`id` DESC
		) AS `pick`
	FROM `stars` s
	WHERE s.`header_image_id` IS NOT NULL
) WHERE `pick` = 1;
