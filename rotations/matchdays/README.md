# Reusable matchday rotations

This reusable plan contains 12 matchdays for squads of six, seven or eight players. Each JSON file contains four 10-minute quarter lineups with five players on the pitch. The six- and seven-player plans are in the `squad-6` and `squad-7` directories; the eight-player plan remains in this directory. Smaller squads use the lowest player numbers.

Across the eight-player plan, each player receives 300 minutes and plays each of the five positions six times. The six- and seven-player plans distribute playing time as evenly as possible across each match and across all 12 matchdays. Each `index.json` lists the matchdays and rotation totals.

Regenerate the rotations after changing the default roster with:

```sh
python3 scripts/generate_rotations.py
```
