CREATE TABLE `log` (
	`id` integer PRIMARY KEY NOT NULL,
	`stamp` text NOT NULL,
	`action` text NOT NULL,
	`body` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `records` (
	`id` text PRIMARY KEY NOT NULL,
	`body` text NOT NULL
);
