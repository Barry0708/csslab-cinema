#!/usr/bin/env python3
"""Convert a Wrangler D1 SQL export to the Records tab without losing legacy tables."""
import argparse
import csv
import json
import sqlite3
from pathlib import Path

TABLES = (
    "members", "google_accounts", "sessions", "passes", "pool", "rounds",
    "choices", "reviews", "member_avatars", "hooks", "films", "votes", "ballots",
)


def key(table, row):
    if table in {"google_accounts"}:
        return str(row["sub"])
    if table in {"sessions", "passes"}:
        return str(row["token"])
    if table == "choices":
        return ":".join(str(row[x]) for x in ("round", "member", "film"))
    if table == "ballots":
        return ":".join(str(row[x]) for x in ("round", "member"))
    if table == "reviews":
        return ":".join(str(row[x]) for x in ("film", "member"))
    if table == "member_avatars":
        return str(row["member"])
    if table == "films":
        return ":".join(str(row[x]) for x in ("week", "key"))
    if table == "votes":
        return ":".join(str(row[x]) for x in ("week", "uid"))
    return str(row["id"])


def convert(sql_path, csv_path):
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript(Path(sql_path).read_text(encoding="utf-8"))
    available = {x[0] for x in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    counts = {}
    with open(csv_path, "w", newline="", encoding="utf-8-sig") as output:
        writer = csv.writer(output)
        writer.writerow(("table", "key", "json"))
        for table in TABLES:
            if table not in available:
                counts[table] = 0
                continue
            seen = set()
            count = 0
            for result in db.execute('SELECT * FROM "' + table + '" ORDER BY rowid'):
                row = dict(result)
                identifier = key(table, row)
                if identifier in seen:
                    raise ValueError(f"Duplicate key in {table}: {identifier}")
                seen.add(identifier)
                writer.writerow((table, identifier, json.dumps(row, ensure_ascii=False, separators=(",", ":"))))
                count += 1
            counts[table] = count
    print(json.dumps(counts, ensure_ascii=False, indent=2))
    print("Total records:", sum(counts.values()))
    print("CSV:", csv_path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sql_export", type=Path)
    parser.add_argument("records_csv", type=Path)
    args = parser.parse_args()
    convert(args.sql_export, args.records_csv)
