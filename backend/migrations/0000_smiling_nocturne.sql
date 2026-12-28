CREATE TABLE `films` (
	`week` text NOT NULL,
	`title` text NOT NULL,
	`key` text NOT NULL,
	PRIMARY KEY(`week`, `key`)
);
--> statement-breakpoint
CREATE TABLE `votes` (
	`week` text NOT NULL,
	`uid` text NOT NULL,
	`title` text NOT NULL,
	`nickname` text NOT NULL,
	`key` text NOT NULL,
	PRIMARY KEY(`week`, `uid`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `votes_week_key_unique` ON `votes` (`week`,`key`);