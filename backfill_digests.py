"""Add inferred manifest digests to the last six months of dated reports."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import json
from pathlib import Path
import re
import sys

from dateutil.relativedelta import relativedelta
from inspect_and_save import REPORTS_DIR
from inspect_latest import Repository, fetch_repo_tags


def backfill(repo: str, files: list[Path]) -> int:
    tags = fetch_repo_tags(Repository("pypa", repo))
    count = 0
    for path in files:
        report = json.loads(path.read_text())
        metadata = report["metadata"]
        repository, tag = metadata["image"].rsplit(":", 1)
        if metadata.get("manifest_digest") or repository != f"quay.io/pypa/{repo}":
            continue
        digest = tags.get(tag, {}).get("manifest_digest")
        if not digest:
            print(f"No digest for {metadata['image']}", file=sys.stderr)
            continue
        metadata.update(manifest_digest=digest, digest_source="backfill")
        path.write_text(json.dumps(report, indent=2))
        count += 1
    return count


def main():
    cutoff = (date.today() - relativedelta(months=6)).strftime("%Y.%m.%d")
    groups = defaultdict(list)
    for path in REPORTS_DIR.glob("quay.io_pypa_*.json"):
        match = re.fullmatch(r"quay.io_pypa_([\w]+)_(\d{4}\.\d{2}\.\d{2})-\d+", path.stem)
        if match and match[2] >= cutoff:
            groups[match[1]].append(path)

    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(backfill, repo, files) for repo, files in groups.items()]
        print(f"Added digests to {sum(job.result() for job in jobs)} reports since {cutoff}")


if __name__ == "__main__":
    main()
