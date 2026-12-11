-- Tiers in thirds (docs/TIER_SYSTEM.md, "Thirds"). The sheet's whole tiers come back, each split into
-- low, mid and high: step = 3·(N − 1) + third + 1, so Low 1 = 1, Mid 1 = 2, High 1 = 3, Low 2 = 4…
-- `legacy_tier` holds the sheet's own decimal rating, filled in by `npm run import:legacy`, which also
-- re-bins every star from it.
ALTER TABLE `stars` ADD `legacy_tier` real;
--> statement-breakpoint
-- Until import:legacy runs, convert the half-step tiers (old = (t + 1) / 2) to the step whose third
-- holds that rating: floor(1.5·t) + 1. Half-step 11 (old 6.0) → 17 (Mid 6), 22 (old 11.5) → 34 (Low 12).
UPDATE `stars` SET `tier` = CAST(1.5 * `tier` AS integer) + 1;
--> statement-breakpoint
UPDATE `tier_votes` SET `picked_tier` = CAST(1.5 * `picked_tier` AS integer) + 1;
--> statement-breakpoint
UPDATE `submissions` SET `new_star` = json_set(`new_star`, '$.tier', CAST(1.5 * json_extract(`new_star`, '$.tier') AS integer) + 1)
WHERE `new_star` IS NOT NULL AND json_type(`new_star`, '$.tier') = 'integer';
--> statement-breakpoint
UPDATE `submissions` SET `vote` = json_set(`vote`, '$.pickedTier', CAST(1.5 * json_extract(`vote`, '$.pickedTier') AS integer) + 1)
WHERE `vote` IS NOT NULL AND json_type(`vote`, '$.pickedTier') = 'integer';
--> statement-breakpoint
-- List page header pictures are stored per tier ("tier-11"); move each to its step.
-- (Through a temporary name, since tier-1 → tier-2 would collide with the old tier-2.)
UPDATE `site_headers` SET `slot` = 'moving-' || (CAST(1.5 * CAST(substr(`slot`, 6) AS integer) AS integer) + 1) WHERE `slot` LIKE 'tier-%';
--> statement-breakpoint
UPDATE `site_headers` SET `slot` = 'tier-' || substr(`slot`, 8) WHERE `slot` LIKE 'moving-%';
--> statement-breakpoint
-- Audit entries that changed a whole-number tier, so history and reverts read on the new scale.
UPDATE `audit_log` SET `before` = json_set(`before`, '$.tier', CAST(1.5 * json_extract(`before`, '$.tier') AS integer) + 1)
WHERE `action` IN ('star.update', 'star.consensus') AND json_type(`before`, '$.tier') = 'integer' AND json_type(`after`, '$.tier') = 'integer';
--> statement-breakpoint
UPDATE `audit_log` SET `after` = json_set(`after`, '$.tier', CAST(1.5 * json_extract(`after`, '$.tier') AS integer) + 1)
WHERE `action` IN ('star.update', 'star.consensus') AND json_type(`after`, '$.tier') = 'integer' AND json_type(`before`, '$.tier') = 'integer';
