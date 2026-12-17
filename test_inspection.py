import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import backfill_digests
import inspect_and_save
import inspect_latest


class InspectionTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.reports = Path(directory.name)
        self.repo = inspect_latest.Repository("pypa", "manylinux2014_x86_64")
        self.tag = "2026.12.09-1"
        self.image = f"quay.io/pypa/{self.repo.name}:{self.tag}"
        self.digest = "sha256:" + "a" * 64

    def test_reinspect_only_when_digest_moves(self):
        with patch.object(inspect_and_save, "REPORTS_DIR", self.reports), patch.object(
            inspect_and_save, "inspect_image", return_value={"log": []}
        ) as run:
            image = inspect_latest.Image(self.repo, self.tag, self.digest)
            inspect_latest.inspect_image_wrapper(image)
            inspect_latest.inspect_image_wrapper(image)
            run.assert_called_once_with(f"quay.io/pypa/{self.repo.name}@{self.digest}")
            report = next(self.reports.glob("*.json"))
            original = report.read_text()
            metadata = json.loads(original)["metadata"]
            self.assertEqual(metadata["image"], self.image)
            self.assertEqual(metadata["digest_source"], "inspection")
            replacement = "sha256:" + "b" * 64
            run.side_effect = RuntimeError("Docker failed")
            with self.assertRaisesRegex(RuntimeError, "Docker failed"):
                inspect_and_save.inspect_and_save(self.image, digest=replacement)
            self.assertEqual(report.read_text(), original)
            run.side_effect = None
            inspect_and_save.inspect_and_save(self.image, digest=replacement)
            self.assertEqual(json.loads(report.read_text())["metadata"]["manifest_digest"], replacement)

    def test_backfill_only_missing_digests(self):
        report = self.reports / "report.json"
        report.write_text(json.dumps({"metadata": {"image": self.image}}))
        tags = {self.tag: {"manifest_digest": self.digest}}
        with patch.object(backfill_digests, "fetch_repo_tags", return_value=tags):
            self.assertEqual(backfill_digests.backfill(self.repo.name, [report]), 1)
            self.assertEqual(backfill_digests.backfill(self.repo.name, [report]), 0)
        self.assertEqual(json.loads(report.read_text())["metadata"]["digest_source"], "backfill")
