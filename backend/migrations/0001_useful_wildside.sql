CREATE TABLE `sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`name` text NOT NULL,
	`expires` text NOT NULL
);
