"""Export actual monitoring snapshots from the monitor-data checkout for Pages."""

import argparse
import json
import subprocess
from datetime import datetime
from pathlib import Path


MAX_CHECKS = 24


def compact_history(snapshots, public_urls=None):
    by_time = {}
    for snapshot in snapshots:
        checked_at = snapshot["checkedAt"]
        if checked_at is None:
            continue
        instant = datetime.fromisoformat(checked_at.replace("Z", "+00:00"))
        if instant.tzinfo is None:
            raise ValueError(f"Missing time zone in snapshot: {checked_at}")
        results = {
            site["url"]: site["status"]
            for site in snapshot["sites"]
            if site["status"] in {"up", "down"} and site.get("checkedAt")
            and (public_urls is None or site["url"] in public_urls)
        }
        by_time[instant] = {"checkedAt": checked_at, "results": results}
    return {"checks": [by_time[t] for t in sorted(by_time)[-MAX_CHECKS:]]}


def snapshots_in_git(repo):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(repo), *args], encoding="utf-8")

    commits = git("rev-list", f"--max-count={MAX_CHECKS}", "HEAD", "--", "status.json")
    for commit in reversed(commits.splitlines()):
        yield json.loads(git("show", f"{commit}:status.json"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--public-status", type=Path, help="Include only sites in the published snapshot")
    args = parser.parse_args()
    public_urls = None
    if args.public_status:
        snapshot = json.loads(args.public_status.read_text(encoding="utf-8"))
        public_urls = {site["url"] for site in snapshot["sites"]}
    history = compact_history(snapshots_in_git(args.repo), public_urls)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":")) + "\n",
                         encoding="utf-8")
    temporary.replace(args.output)
    print(f"Exported {len(history['checks'])} recorded checks")


if __name__ == "__main__":
    main()
