"""Validate, normalize, and de-duplicate coordination records from a CSV file."""

import argparse
import csv
from pathlib import Path

FIELDS = ("issue_id", "discipline", "status", "title")
STATUSES = {"open": "Open", "in review": "In review", "resolved": "Resolved"}


def transform(source, destination, rejects):
    if len({path.resolve() for path in (source, destination, rejects)}) != 3:
        raise ValueError("Use a different path for the input and each output.")
    with source.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        columns = reader.fieldnames or []
        if any(field not in columns for field in FIELDS) or len(columns) != len(set(columns)):
            raise ValueError("CSV must have unique columns and include: " + ", ".join(FIELDS))
        accepted = []
        rejected = []
        seen = set()
        for line, raw in enumerate(reader, start=2):
            row = {field: " ".join((raw[field] or "").split()) for field in FIELDS}
            row["issue_id"] = row["issue_id"].upper()
            row["discipline"] = row["discipline"].title()
            issue_id = row["issue_id"]
            status = STATUSES.get(row["status"].lower())
            if None in raw or not all(row.values()):
                reason = "Expected columns and nonempty required fields"
            elif status is None:
                reason = "Unknown status"
            elif issue_id in seen:
                reason = "Duplicate issue ID"
            else:
                row["status"] = status
                seen.add(issue_id)
                accepted.append(row)
                continue
            rejected.append({"record": line, **row, "reason": reason})

    for path, columns, rows in (
        (destination, FIELDS, accepted),
        (rejects, ("record", *FIELDS, "reason"), rejected),
    ):
        with path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)
    return len(accepted), len(rejected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("clean", type=Path)
    parser.add_argument("rejects", type=Path)
    args = parser.parse_args()
    try:
        good, bad = transform(args.input, args.clean, args.rejects)
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(1, f"CSV processing failed: {error}\n")
    print(f"{good} accepted, {bad} rejected")
