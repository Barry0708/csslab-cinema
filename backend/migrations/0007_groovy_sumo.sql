CREATE TABLE `choices` (
	`round` integer NOT NULL,
	`member` integer NOT NULL,
	`film` integer NOT NULL,
	PRIMARY KEY(`round`, `member`, `film`)
);
--> statement-breakpoint
ALTER TABLE `pool` ADD `watchTime` text;--> statement-breakpoint
ALTER TABLE `rounds` ADD `screening` text;