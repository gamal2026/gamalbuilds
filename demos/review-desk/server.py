"""Run the portfolio with a local SQLite API for the Review Desk demo."""

import argparse
import functools
import json
import re
import sqlite3
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
API = "/api/review/issues"
STATUSES = ("Open", "In review", "Resolved")
DISCIPLINES = ("Architecture", "Mechanical", "Electrical", "Plumbing", "General")
SAMPLE = (
    ("m21", "Check duct clearance at Level 02", "Mechanical", "Open"),
    ("e14", "Confirm panel access at the service room", "Electrical", "In review"),
    ("a32", "Update the door schedule", "Architecture", "Resolved"),
)


class ReviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, database, **kwargs):
        self.database = database
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_json(self, value, status=200):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def issues(self, db):
        db.row_factory = sqlite3.Row
        return [dict(row) for row in db.execute(
            "SELECT id, title, discipline, status FROM issue ORDER BY rowid"
        )]

    def do_GET(self):
        if urlsplit(self.path).path != API:
            return super().do_GET()
        with closing(sqlite3.connect(self.database)) as db:
            self.send_json(self.issues(db))

    def do_POST(self):
        if urlsplit(self.path).path != API:
            return self.send_json({"error": "Unknown route"}, 404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096 or self.headers.get_content_type() != "application/json":
                raise ValueError("Expected a JSON request body up to 4096 bytes")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Expected a JSON object")
            with closing(sqlite3.connect(self.database)) as db, db:
                if data.get("action") == "add":
                    issue = data.get("issue")
                    if not isinstance(issue, dict):
                        raise ValueError("Expected an issue object")
                    identifier = issue.get("id")
                    title = issue.get("title")
                    discipline = issue.get("discipline")
                    if (not isinstance(identifier, str) or not re.fullmatch(r"[a-zA-Z0-9-]{1,40}", identifier)
                            or not isinstance(title, str) or not 0 < len(title.strip()) <= 120
                            or discipline not in DISCIPLINES):
                        raise ValueError("Invalid issue")
                    db.execute("INSERT INTO issue VALUES (?, ?, ?, ?)", (identifier, title.strip(), discipline, "Open"))
                elif data.get("action") == "status":
                    identifier, status = data.get("id"), data.get("status")
                    if not isinstance(identifier, str) or status not in STATUSES:
                        raise ValueError("Invalid status")
                    change = db.execute("UPDATE issue SET status = ? WHERE id = ?", (status, identifier))
                    if not change.rowcount:
                        return self.send_json({"error": "Unknown issue"}, 404)
                else:
                    raise ValueError("Unknown action")
                rows = self.issues(db)
            self.send_json(rows)
        except ValueError as error:
            self.send_json({"error": str(error)}, 400)
        except sqlite3.IntegrityError:
            self.send_json({"error": "Issue already exists"}, 409)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True, help="SQLite file outside the portfolio directory")
    parser.add_argument("--port", type=int, default=8010)
    args = parser.parse_args()
    path = args.db.resolve()
    if path.is_relative_to(ROOT):
        parser.error("The database must stay outside the directory served by the demo.")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS issue (id TEXT PRIMARY KEY, title TEXT, discipline TEXT, status TEXT)")
        db.executemany("INSERT OR IGNORE INTO issue VALUES (?, ?, ?, ?)", SAMPLE)
    handler = functools.partial(ReviewHandler, database=path)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Review Desk at http://127.0.0.1:{args.port}/demos/review-desk/", flush=True)
        server.serve_forever()
