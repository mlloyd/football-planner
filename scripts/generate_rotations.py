#!/usr/bin/env python3
"""Generate 12 reusable, balanced matchday rotation files."""

from itertools import permutations
import json
from pathlib import Path
import random
import re


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "rotations" / "matchdays"
MATCHDAY_COUNT = 12
QUARTER_MINUTES = 10
POSITIONS = (
    "Goalkeeper",
    "Defender",
    "Left Midfield",
    "Right Midfield",
    "Forward",
)
REST_PATTERN = (
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 0),
    (1, 2, 3),
)


def load_player_ids():
    source = (ROOT / "player-ids.js").read_text(encoding="utf-8")
    player_ids = re.findall(r'^\s*"(player\d+)",?\s*$', source, flags=re.MULTILINE)
    if player_ids != [f"player{number}" for number in range(1, 9)]:
        raise ValueError("The rotation plan requires player1 through player8.")
    return player_ids


def assign_positions(active, counts, rng, role_permutations):
    best_score = None
    best_assignments = []
    for assignment in role_permutations:
        score = sum(counts[player][role] for player, role in zip(active, assignment))
        if best_score is None or score < best_score:
            best_score = score
            best_assignments = [assignment]
        elif score == best_score:
            best_assignments.append(assignment)
    return rng.choice(best_assignments)


def build_rotations(players):
    matchdays = []
    total_minutes = {player: 0 for player in players}
    position_counts = {player: {position: 0 for position in POSITIONS} for player in players}
    role_permutations = tuple(permutations(range(len(POSITIONS))))

    for block in range(MATCHDAY_COUNT // 4):
        ordered_players = [players[(index + block * 3) % len(players)] for index in range(len(players))]
        block_position_counts = {index: [0] * len(POSITIONS) for index in range(len(ordered_players))}
        rng = random.Random(4)

        for matchday_in_block in range(4):
            matchday_number = block * 4 + matchday_in_block + 1
            matchday_minutes = {player: 0 for player in players}
            quarters = []
            offset = (matchday_in_block * 2) % len(players)

            for quarter_index, base_rest in enumerate(REST_PATTERN):
                rest_indexes = {(index + offset) % len(players) for index in base_rest}
                active_indexes = [index for index in range(len(players)) if index not in rest_indexes]
                active = [ordered_players[index] for index in active_indexes]
                assignment = assign_positions(active_indexes, block_position_counts, rng, role_permutations)

                lineup = []
                for player_index, role_index in zip(active_indexes, assignment):
                    player = ordered_players[player_index]
                    position = POSITIONS[role_index]
                    block_position_counts[player_index][role_index] += 1
                    matchday_minutes[player] += 1
                    position_counts[player][position] += 1
                    lineup.append({"player": player, "position": position})
                lineup.sort(key=lambda slot: POSITIONS.index(slot["position"]))

                substitutes = [ordered_players[index] for index in sorted(rest_indexes)]
                quarters.append({
                    "number": quarter_index + 1,
                    "lineup": lineup,
                    "substitutes": substitutes,
                })

            minutes = {player: count * QUARTER_MINUTES for player, count in matchday_minutes.items()}
            for player, total in minutes.items():
                total_minutes[player] += total
            matchdays.append({
                "matchday": matchday_number,
                "quarterMinutes": QUARTER_MINUTES,
                "quarters": quarters,
                "minutes": minutes,
            })

        if any(count != 2 for player_counts in block_position_counts.values() for count in player_counts):
            raise ValueError(f"Position assignments were not balanced in matchday block {block + 1}.")

    if any(total != 300 for total in total_minutes.values()):
        raise ValueError("Each player must receive 300 minutes across the 12 matchdays.")
    if any(
        count != 6
        for player_counts in position_counts.values()
        for count in player_counts.values()
    ):
        raise ValueError("Each player must play each position six times across the 12 matchdays.")
    return matchdays, total_minutes, position_counts


def build_smaller_rotations(players):
    matchdays = []
    total_minutes = {player: 0 for player in players}
    position_counts = {player: {position: 0 for position in POSITIONS} for player in players}
    counts = [[0] * len(POSITIONS) for _ in players]
    role_permutations = tuple(permutations(range(len(POSITIONS))))
    rng = random.Random(4)
    substitute_count = len(players) - len(POSITIONS)

    for matchday_number in range(1, MATCHDAY_COUNT + 1):
        minutes = {player: 0 for player in players}
        quarters = []
        for quarter_index in range(4):
            start = ((matchday_number - 1) * 4 + quarter_index) * substitute_count
            rest_indexes = {(start + index) % len(players) for index in range(substitute_count)}
            active_indexes = [index for index in range(len(players)) if index not in rest_indexes]
            assignment = assign_positions(active_indexes, counts, rng, role_permutations)
            lineup = []
            for player_index, role_index in zip(active_indexes, assignment):
                player = players[player_index]
                position = POSITIONS[role_index]
                counts[player_index][role_index] += 1
                position_counts[player][position] += 1
                minutes[player] += QUARTER_MINUTES
                total_minutes[player] += QUARTER_MINUTES
                lineup.append({"player": player, "position": position})
            lineup.sort(key=lambda slot: POSITIONS.index(slot["position"]))
            quarters.append({
                "number": quarter_index + 1,
                "lineup": lineup,
                "substitutes": [players[index] for index in sorted(rest_indexes)],
            })
        matchdays.append({
            "matchday": matchday_number,
            "quarterMinutes": QUARTER_MINUTES,
            "quarters": quarters,
            "minutes": minutes,
        })
    return matchdays, total_minutes, position_counts


def validate_matchday(matchday, players):
    if not 1 <= matchday["matchday"] <= MATCHDAY_COUNT:
        raise ValueError(f"Matchday number must be between 1 and {MATCHDAY_COUNT}.")
    if len(matchday["quarters"]) != 4:
        raise ValueError(f"Matchday {matchday['matchday']} must have four quarters.")
    for quarter in matchday["quarters"]:
        lineup = quarter["lineup"]
        if len(lineup) != 5 or len({slot["player"] for slot in lineup}) != 5:
            raise ValueError(f"Matchday {matchday['matchday']} Q{quarter['number']} must have five unique players.")
        if {slot["position"] for slot in lineup} != set(POSITIONS):
            raise ValueError(f"Matchday {matchday['matchday']} Q{quarter['number']} has an invalid position mix.")
        if len(quarter["substitutes"]) != len(players) - 5 or len(set(quarter["substitutes"])) != len(quarter["substitutes"]) or set(quarter["substitutes"]) & {
            slot["player"] for slot in lineup
        }:
            raise ValueError(f"Matchday {matchday['matchday']} Q{quarter['number']} has invalid substitutes.")
        if set(quarter["substitutes"]) | {slot["player"] for slot in lineup} != set(players):
            raise ValueError(f"Matchday {matchday['matchday']} Q{quarter['number']} does not include the full squad.")


def write_rotations(players, output):
    matchdays, total_minutes, position_counts = (
        build_rotations(players) if len(players) == 8 else build_smaller_rotations(players)
    )
    for matchday in matchdays:
        validate_matchday(matchday, players)

    output.mkdir(parents=True, exist_ok=True)
    entries = []
    for matchday in matchdays:
        filename = f"matchday-{matchday['matchday']:02d}.json"
        entries.append({"matchday": matchday["matchday"], "file": filename})
        (output / filename).write_text(
            json.dumps(matchday, indent=2) + "\n",
            encoding="utf-8",
        )

    manifest = {
        "team": "Team",
        "players": players,
        "quarterMinutes": QUARTER_MINUTES,
        "positions": list(POSITIONS),
        "matchdays": entries,
        "totalMinutes": total_minutes,
        "positionCounts": position_counts,
    }
    (output / "index.json").write_text(
        json.dumps(manifest, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Generated and validated {len(matchdays)} reusable matchdays in {output.relative_to(ROOT)}.")


def main():
    players = load_player_ids()
    for size in (6, 7, 8):
        write_rotations(players[:size], OUTPUT if size == 8 else OUTPUT / f"squad-{size}")


if __name__ == "__main__":
    main()
