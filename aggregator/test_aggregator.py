"""Unit tests for the private-lobby aggregation gate.

Run from the repository root:

    python -m unittest aggregator.test_aggregator

The aggregator imports boto3 at module load (and builds an S3 client), so a
minimal stub is installed before the import. The tests only exercise
``aggregate_matches``, which performs no S3 I/O.
"""

from __future__ import annotations

import sys
import types
import unittest

if "boto3" not in sys.modules:
    _boto3 = types.ModuleType("boto3")
    _boto3.client = lambda *args, **kwargs: types.SimpleNamespace()  # type: ignore[attr-defined]
    sys.modules["boto3"] = _boto3

import aggregator.aggregator as agg  # noqa: E402


def _match(match_id: str, lobby_type):
    players = []
    for index in range(10):
        team = "radiant" if index < 5 else "dire"
        players.append(
            {
                "account_id": str(1000 + index),
                "hero_id": 1 + index,
                "team": team,
                "kills": 1,
                "deaths": 1,
                "assists": 1,
                "win": team == "radiant",
            }
        )
    match = {
        "match_id": match_id,
        "duration": 1800,
        "radiant_win": True,
        "start_time": 1700000000,
        "players": players,
    }
    if lobby_type is not None:
        match["lobby_type"] = lobby_type
    return match


class LobbyGateTests(unittest.TestCase):
    def test_private_lobby_included(self):
        stats, counts, _ = agg.aggregate_matches([("parsed/1.json", _match("1", 1))])
        self.assertEqual(stats["summary"]["total_matches"], 1)
        self.assertEqual(counts["valid_matches"], 1)
        self.assertEqual(counts["excluded_non_lobby"], 0)

    def test_public_matchmaking_excluded(self):
        for lobby_type in (0, 7):
            with self.subTest(lobby_type=lobby_type):
                stats, counts, _ = agg.aggregate_matches(
                    [("parsed/1.json", _match("1", lobby_type))]
                )
                self.assertEqual(stats["summary"]["total_matches"], 0)
                self.assertEqual(counts["excluded_non_lobby"], 1)

    def test_numeric_string_lobby_type(self):
        stats, counts, _ = agg.aggregate_matches(
            [("parsed/1.json", _match("1", "0")), ("parsed/2.json", _match("2", "1"))]
        )
        self.assertEqual(stats["summary"]["total_matches"], 1)
        self.assertEqual(counts["excluded_non_lobby"], 1)

    def test_missing_lobby_type_fails_closed(self):
        stats, counts, _ = agg.aggregate_matches([("parsed/1.json", _match("1", None))])
        self.assertEqual(stats["summary"]["total_matches"], 0)
        self.assertEqual(counts["excluded_non_lobby"], 1)

    def test_mixed_dataset_keeps_only_lobbies(self):
        matches = [
            ("parsed/1.json", _match("1", 1)),
            ("parsed/2.json", _match("2", 0)),
            ("parsed/3.json", _match("3", 1)),
            ("parsed/4.json", _match("4", 7)),
        ]
        stats, counts, summaries = agg.aggregate_matches(matches)
        self.assertEqual(stats["summary"]["total_matches"], 2)
        self.assertEqual(counts["excluded_non_lobby"], 2)
        self.assertEqual({s["match_id"] for s in summaries}, {"1", "3"})


class WinRateConfidenceTests(unittest.TestCase):
    def test_sustained_record_outranks_tiny_perfect_sample(self):
        perfect_start = agg._wilson_lower_bound(2, 2)
        sustained_record = agg._wilson_lower_bound(12, 16)

        self.assertLess(perfect_start, sustained_record)
        self.assertAlmostEqual(perfect_start, 34.24, places=2)
        self.assertAlmostEqual(sustained_record, 50.5, places=1)

    def test_player_record_publishes_raw_and_confidence_win_rates(self):
        record = agg._finalize_player_record(
            {"matches": 2, "wins": 2, "kills": 0, "deaths": 0, "assists": 0}
        )

        self.assertEqual(record["win_rate"], 100.0)
        self.assertLess(record["win_rate_confidence"], record["win_rate"])


class BehaviorAggregationTests(unittest.TestCase):
    def test_publishes_count_only_activity_and_proxy_score(self):
        matches = []
        for match_id in ("1", "2", "3"):
            match = _match(match_id, 1)
            match["players"][0]["behavior"] = {
                "chat_messages": 6,
                "pings": 9,
                "ping_bursts": 2,
                "disconnects": 1,
                "abandons": 0,
                "chatwheel": {"71": 1},
            }
            matches.append((f"parsed/{match_id}.json", match))

        stats, _, _ = agg.aggregate_matches(matches)
        behavior = stats["behavior"]["players"]["1000"]

        self.assertEqual(behavior["matches"], 3)
        self.assertEqual(behavior["chat_messages"], 18)
        self.assertEqual(behavior["pings"], 27)
        self.assertEqual(behavior["ping_bursts"], 6)
        self.assertEqual(behavior["chatwheel"], {"71": 3})
        self.assertEqual(behavior["disruptive_score"], 100.0)


class AssistAchievementTests(unittest.TestCase):
    def test_best_assists_counts_only_wins_in_valid_lobbies(self):
        matches = []
        for match_id, lobby, win, assists in [("1", 1, True, 30), ("2", 1, False, 60), ("3", 0, True, 70), ("4", 1, True, 20)]:
            match = _match(match_id, lobby)
            match["players"][0]["win"] = win
            match["players"][0]["assists"] = assists
            matches.append((match_id, match))
        stats, _, _ = agg.aggregate_matches(matches)
        self.assertEqual(stats["players"]["1000"]["best_win_assists"], 30)
        self.assertEqual(stats["players"]["1005"]["best_win_assists"], 0)


class WinStreakTests(unittest.TestCase):
    def test_best_streak_uses_full_chronological_player_history(self):
        matches = []
        for i in range(16):
            match = _match(str(i), 1)
            match["start_time"] = i + 1
            match["players"][0]["win"] = i < 10 or i >= 13
            if i == 5:
                match["players"][0]["account_id"] = None
            matches.append((str(i), match))
        stats, _, _ = agg.aggregate_matches(reversed(matches))
        self.assertEqual(stats["players"]["1000"]["best_win_streak"], 9)
        self.assertEqual(stats["players"]["1005"]["best_win_streak"], 0)

    def test_loss_breaks_streak_and_excluded_matches_do_not_count(self):
        matches = []
        for i in range(9):
            match = _match(str(i), 0 if i == 4 else 1)
            match["start_time"] = i
            match["players"][0]["win"] = i != 5
            matches.append((str(i), match))
        stats, _, _ = agg.aggregate_matches(matches)
        self.assertEqual(stats["players"]["1000"]["best_win_streak"], 4)


class TrophyAggregationTests(unittest.TestCase):
    def test_trophy_records_use_only_qualifying_valid_matches(self):
        matches = []
        for match_id, lobby, win, kills, deaths, assists, last_hits, net_worth in [
            ("1", 1, True, 8, 0, 5, 350, 26000),
            ("2", 1, True, 20, 1, 0, 600, 40000),
            ("3", 1, False, 50, 0, 50, 700, 50000),
            ("4", 0, True, 99, 0, 99, 999, 99999),
        ]:
            match = _match(match_id, lobby)
            player = match["players"][0]
            player.update({
                "win": win,
                "kills": kills,
                "deaths": deaths,
                "assists": assists,
                "last_hits": last_hits,
                "networth": net_worth,
            })
            matches.append((f"parsed/{match_id}.json", match))

        stats, _, _ = agg.aggregate_matches(matches)
        player = stats["players"]["1000"]
        self.assertEqual(player["best_deathless_victory"], 13)
        self.assertEqual(player["best_deathless_victory_match_id"], "1")
        self.assertEqual(player["best_win_assists"], 5)
        self.assertEqual(player["best_win_assists_match_id"], "1")
        self.assertEqual(player["best_slayer"], 20)
        self.assertEqual(player["best_slayer_match_id"], "2")
        self.assertEqual(player["best_farm_machine"], 700)
        self.assertEqual(player["best_farm_machine_match_id"], "3")
        self.assertEqual(player["best_golden_hoard"], 50000)
        self.assertEqual(player["best_golden_hoard_match_id"], "3")
        # A player without any qualifying record publishes no match id.
        self.assertIsNone(stats["players"]["1005"]["best_deathless_victory_match_id"])

    def test_tie_keeps_the_earliest_match(self):
        matches = []
        for match_id, start in (("20", 200), ("10", 100)):
            match = _match(match_id, 1)
            match["start_time"] = start
            match["players"][0].update({"kills": 12, "deaths": 0, "assists": 0, "win": True})
            matches.append((f"parsed/{match_id}.json", match))
        stats, _, _ = agg.aggregate_matches(matches)
        self.assertEqual(stats["players"]["1000"]["best_slayer_match_id"], "10")

    def test_ward_and_healing_records_track_best_match(self):
        matches = []
        for match_id, start, obs, sen, healing in [
            ("1", 100, 4, 2, 5000.9),
            ("2", 200, 1, 2, 9000.4),
            ("3", 300, None, None, None),
        ]:
            match = _match(match_id, 1)
            match["start_time"] = start
            match["players"][0].update({"obs_placed": obs, "sen_placed": sen, "hero_healing": healing})
            matches.append((f"parsed/{match_id}.json", match))

        stats, _, _ = agg.aggregate_matches(matches)
        player = stats["players"]["1000"]
        # Wards are observers + sentries from the same match (4 + 2).
        self.assertEqual(player["best_ward_master"], 6)
        self.assertEqual(player["best_ward_master_match_id"], "1")
        # Healing keeps the higher match and truncates the parser's float.
        self.assertEqual(player["best_healer"], 9000)
        self.assertEqual(player["best_healer_match_id"], "2")
        # A player with no telemetry publishes 0 and no match id.
        self.assertEqual(stats["players"]["1001"]["best_ward_master"], 0)
        self.assertIsNone(stats["players"]["1001"]["best_ward_master_match_id"])
        self.assertEqual(stats["players"]["1001"]["best_healer"], 0)
        self.assertIsNone(stats["players"]["1001"]["best_healer_match_id"])

    def test_ward_master_ignores_matches_without_ward_data(self):
        match = _match("1", 1)
        match["players"][0].update({"obs_placed": None, "sen_placed": None, "hero_healing": None})
        stats, _, _ = agg.aggregate_matches([("parsed/1.json", match)])
        self.assertIsNone(stats["players"]["1000"]["best_ward_master_match_id"])
        self.assertIsNone(stats["players"]["1000"]["best_healer_match_id"])

    def test_disabler_tracks_highest_stun_duration_and_match(self):
        matches = []
        for match_id, start, stuns in (("1", 100, 82.7), ("2", 200, 143.9), ("3", 300, None)):
            match = _match(match_id, 1)
            match["start_time"] = start
            match["players"][0]["stuns"] = stuns
            matches.append((f"parsed/{match_id}.json", match))

        stats, _, summaries = agg.aggregate_matches(matches)
        player = stats["players"]["1000"]
        self.assertEqual(player["best_disabler"], 143)
        self.assertEqual(player["best_disabler_match_id"], "2")
        self.assertEqual(summaries[1]["players"][0]["stuns"], 143.9)
        self.assertEqual(stats["players"]["1001"]["best_disabler"], 0)
        self.assertIsNone(stats["players"]["1001"]["best_disabler_match_id"])


class PlayerRecentResultsTests(unittest.TestCase):
    def test_publishes_newest_four_outcomes_per_player(self):
        matches = []
        for match_id, start_time, win in [
            ("1", 100, True),
            ("2", 500, False),
            ("3", 300, True),
            ("4", 400, True),
            ("5", 200, False),
        ]:
            match = _match(match_id, 1)
            match["start_time"] = start_time
            match["players"][0]["win"] = win
            matches.append((f"parsed/{match_id}.json", match))

        stats, _, _ = agg.aggregate_matches(matches)

        self.assertEqual(stats["player_recent_results"]["1000"], ["L", "W", "W", "L"])


class MatchItemsTests(unittest.TestCase):
    def test_publishes_final_inventory_and_defaults_to_empty(self):
        match = _match("1", 1)
        match["players"][0]["final_items"] = ["blink", None, "manta", None, None, None]
        match["players"][0]["neutral_item"] = "giant_maul"
        match["players"][0]["items"] = [{"item": "blink", "time": 900}]

        _, _, summaries = agg.aggregate_matches([("parsed/1.json", match)])
        players = summaries[0]["players"]

        self.assertEqual(players[0]["final_items"], ["blink", None, "manta", None, None, None])
        self.assertEqual(players[0]["neutral_item"], "giant_maul")
        self.assertNotIn("items", players[0])
        self.assertEqual(players[1]["final_items"], [])
        self.assertIsNone(players[1]["neutral_item"])


class MatchScoreboardStatsTests(unittest.TestCase):
    def test_publishes_economy_and_damage_or_none(self):
        match = _match("1", 1)
        match["players"][0].update(
            {"networth": 22900, "last_hits": 54, "denies": 6, "hero_damage": 9900, "tower_damage": 1600,
             "obs_placed": 3, "sen_placed": 2, "hero_healing": 4200.5}
        )

        _, _, summaries = agg.aggregate_matches([("parsed/1.json", match)])
        players = summaries[0]["players"]

        self.assertEqual(players[0]["net_worth"], 22900)
        self.assertEqual(players[0]["last_hits"], 54)
        self.assertEqual(players[0]["denies"], 6)
        self.assertEqual(players[0]["hero_damage"], 9900)
        self.assertEqual(players[0]["tower_damage"], 1600)
        self.assertEqual(players[0]["obs_placed"], 3)
        self.assertEqual(players[0]["sen_placed"], 2)
        self.assertEqual(players[0]["hero_healing"], 4200.5)
        self.assertIsNone(players[1]["net_worth"])
        self.assertIsNone(players[1]["hero_damage"])
        self.assertIsNone(players[1]["obs_placed"])
        self.assertIsNone(players[1]["hero_healing"])


if __name__ == "__main__":
    unittest.main()
