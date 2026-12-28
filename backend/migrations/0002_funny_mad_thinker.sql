CREATE TABLE `ballots` (
	`round` integer NOT NULL,
	`member` integer NOT NULL,
	`film` integer NOT NULL,
	PRIMARY KEY(`round`, `member`)
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`secret` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_name_unique` ON `members` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_secret_unique` ON `members` (`secret`);--> statement-breakpoint
CREATE TABLE `passes` (
	`token` text PRIMARY KEY NOT NULL,
	`member` integer,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pool` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`year` text NOT NULL,
	`summary` text NOT NULL,
	`poster` text NOT NULL,
	`link` text NOT NULL,
	`trailer` text NOT NULL,
	`author` integer NOT NULL,
	`watched` text,
	`removed` integer DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE `rounds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`status` text NOT NULL,
	`winner` integer,
	`started` text NOT NULL,
	`ended` text
);
