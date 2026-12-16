import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from check_history import compact_history


def snapshot(second, **statuses):
    checked_at = f"2026-12-13T02:00:{second:02}Z"
    return {
        "checkedAt": checked_at,
        "sites": [{"url": url, "status": status, "checkedAt": checked_at}
                  for url, status in statuses.items()],
    }


class CheckHistoryTest(unittest.TestCase):
    def test_public_history_excludes_unlisted_urls_in_earlier_checks(self):
        a, b = "https://a.hachile.org/", "https://b.hachile.org/"
        history = compact_history([snapshot(1, **{a: "up", b: "down"})], {a})
        self.assertEqual(history["checks"][0]["results"], {a: "up"})

    def test_oldest_first_real_observations_only(self):
        a, b = "https://a.hachile.org/", "https://b.hachile.org/"
        older = snapshot(7, **{a: "down", b: "unknown"})
        newer = snapshot(50, **{a: "up", b: "up"})
        self.assertEqual(compact_history([newer, older, newer, {"checkedAt": None}]), {
            "checks": [
                {"checkedAt": older["checkedAt"], "results": {a: "down"}},
                {"checkedAt": newer["checkedAt"], "results": {a: "up", b: "up"}},
            ]
        })

    def test_no_padding_and_only_the_last_twenty_four(self):
        self.assertEqual(compact_history([]), {"checks": []})
        history = compact_history(snapshot(n) for n in range(30))
        self.assertEqual(len(history["checks"]), 24)
        self.assertEqual(history["checks"][0]["checkedAt"], snapshot(6)["checkedAt"])
        self.assertEqual(history["checks"][-1]["checkedAt"], snapshot(29)["checkedAt"])
