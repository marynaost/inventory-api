DROP INDEX `products_sku_lower_unique`;--> statement-breakpoint
-- Hand-edited: SQLite cannot add a NOT NULL column without a default. The UPDATE below fills every row.
ALTER TABLE `products` ADD `sku_key` text NOT NULL DEFAULT '';--> statement-breakpoint
-- unicode_lower() is registered by migrateDb(); it folds like String.prototype.toLowerCase().
UPDATE `products` SET `sku_key` = unicode_lower(`sku`);--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_key_unique` ON `products` (`sku_key`);
