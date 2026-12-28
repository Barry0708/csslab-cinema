CREATE TABLE `reviews` (
	`film` integer NOT NULL,
	`member` integer NOT NULL,
	`score` integer,
	`body` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`film`, `member`)
);
