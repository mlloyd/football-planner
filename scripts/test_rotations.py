import json
from pathlib import Path
import unittest

from generate_rotations import POSITIONS, validate_matchday


ROOT = Path(__file__).resolve().parents[1] / "rotations" / "matchdays"


class RotationTests(unittest.TestCase):
    def test_squad_sizes_and_fairness(self):
        for size in (6, 7, 8):
            with self.subTest(squad_size=size):
                root = ROOT if size == 8 else ROOT / f"squad-{size}"
                manifest = json.loads((root / "index.json").read_text())
                players = [f"player{number}" for number in range(1, size + 1)]
                self.assertEqual(manifest["players"], players)
                self.assertEqual(len(manifest["matchdays"]), 12)
                totals = dict.fromkeys(players, 0)
                position_counts = {player: dict.fromkeys(POSITIONS, 0) for player in players}
                for number, entry in enumerate(manifest["matchdays"], 1):
                    matchday = json.loads((root / entry["file"]).read_text())
                    self.assertEqual(entry["matchday"], number)
                    self.assertEqual(matchday["matchday"], number)
                    validate_matchday(matchday, players)
                    minutes = dict.fromkeys(players, 0)
                    for quarter in matchday["quarters"]:
                        for assignment in quarter["lineup"]:
                            player = assignment["player"]
                            minutes[player] += matchday["quarterMinutes"]
                            position_counts[player][assignment["position"]] += 1
                    self.assertEqual(matchday["minutes"], minutes)
                    self.assertLessEqual(max(minutes.values()) - min(minutes.values()), 10)
                    for player in players:
                        totals[player] += minutes[player]
                self.assertEqual(manifest["totalMinutes"], totals)
                self.assertEqual(manifest["positionCounts"], position_counts)
                self.assertLessEqual(max(totals.values()) - min(totals.values()), 10)
                for counts in position_counts.values():
                    self.assertLessEqual(max(counts.values()) - min(counts.values()), 1)


if __name__ == "__main__":
    unittest.main()
