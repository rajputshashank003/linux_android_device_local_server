"""Outage recording: kills and pauses of the supervisor must leave a record and show on the Logs page."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import reliability_state
from reliability_state import (MAX_OUTAGES, PAUSE_THRESHOLD_SECONDS, ReliabilityState, describe_last_seen,
                               detect_unclean_stop, pause_gap)
import server_logs

HEARTBEAT = {"at": 1000.0, "pid": 42, "backend": "running", "availableMemoryBytes": 300 * 1024 * 1024,
             "memoryPressure": "warning", "network": "healthy", "tunnelEdges": 4}


class UncleanStopTests(unittest.TestCase):
    def test_kill_after_heartbeat_is_reported_with_duration_and_last_state(self):
        outage = detect_unclean_stop({"lastHeartbeat": HEARTBEAT, "cleanShutdown": False}, 2050.0)
        self.assertEqual(outage["startedAt"], 1000.0)
        self.assertEqual(outage["endedAt"], 2050.0)
        self.assertEqual(outage["lastSeen"]["pid"], 42)

    def test_clean_shutdown_is_not_an_outage(self):
        self.assertIsNone(detect_unclean_stop({"lastHeartbeat": HEARTBEAT, "cleanShutdown": True}, 2050.0))

    def test_first_run_and_old_journals_are_not_outages(self):
        self.assertIsNone(detect_unclean_stop({}, 2050.0))
        # A journal written before this feature has no cleanShutdown flag: never invent an outage from it.
        self.assertIsNone(detect_unclean_stop({"lastHeartbeat": HEARTBEAT, "cleanShutdown": None}, 2050.0))
        self.assertIsNone(detect_unclean_stop({"lastHeartbeat": {"at": "bad"}, "cleanShutdown": False}, 2050.0))

    def test_clock_going_backwards_is_ignored(self):
        self.assertIsNone(detect_unclean_stop({"lastHeartbeat": HEARTBEAT, "cleanShutdown": False}, 999.0))


class PauseGapTests(unittest.TestCase):
    def test_normal_loop_ticks_are_not_pauses(self):
        self.assertIsNone(pause_gap(None, 100.0))
        self.assertIsNone(pause_gap(100.0, 103.0))
        self.assertIsNone(pause_gap(100.0, 100.0 + PAUSE_THRESHOLD_SECONDS))

    def test_long_silence_is_a_pause(self):
        self.assertEqual(pause_gap(100.0, 100.0 + 1050), 1050)


class SupervisorLoopTests(unittest.TestCase):
    def test_pause_is_measured_across_the_sleep_only(self):
        # Regression: measuring from the top of the loop counted a slow backend start (up to 120 s) as an outage.
        lines = [line.strip() for line in (Path(__file__).resolve().parents[1] / "lan_host.py").read_text().splitlines()]
        sleep_at = lines.index("time.sleep(POLL_SECONDS)")
        self.assertEqual(lines[sleep_at - 1], "last_wall = time.time()")
        self.assertEqual(sum(1 for line in lines if line.startswith("last_wall =")), 2)  # initial None + before sleep


class DescribeTests(unittest.TestCase):
    def test_last_seen_lists_measurements_without_secrets(self):
        text = describe_last_seen(HEARTBEAT)
        for part in ("300 MiB RAM free", "memory pressure warning", "network healthy", "4 tunnel edges", "backend running"):
            self.assertIn(part, text)

    def test_missing_heartbeat_says_so(self):
        self.assertEqual(describe_last_seen(None), "No earlier heartbeat was recorded.")
        self.assertEqual(describe_last_seen({"at": 1.0}), "Last heartbeat had no measurements.")


class JournalTests(unittest.TestCase):
    def test_outages_persist_survive_restart_and_stay_bounded(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "reliability.json"
            state = ReliabilityState(path)
            state.update(lastHeartbeat=HEARTBEAT, cleanShutdown=False)
            for number in range(MAX_OUTAGES + 5):
                state.record_outage("paused", number, number + 90, HEARTBEAT)
            # Routine events must not push outages out of the journal.
            for number in range(reliability_state.MAX_EVENTS + 10):
                state.record_event("INFO", "network", "sample", "x", timestamp=number)
            restored = ReliabilityState(path).snapshot()
            self.assertEqual(len(restored["outages"]), MAX_OUTAGES)
            self.assertEqual(restored["outages"][-1]["durationSeconds"], 90.0)
            self.assertEqual(restored["lastHeartbeat"]["pid"], 42)
            self.assertIs(restored["cleanShutdown"], False)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_unknown_outage_kind_is_normalised(self):
        with tempfile.TemporaryDirectory() as directory:
            row = ReliabilityState(Path(directory) / "r.json").record_outage("<script>", 1, 2, "not a dict")
            self.assertEqual(row["kind"], "paused")
            self.assertIsNone(row["lastSeen"])


class LogsPageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.log_dir = Path(self.temp.name)
        self.patches = [patch.object(server_logs, 'LOG_DIR', self.log_dir),
                        patch.object(server_logs, 'AUDIT_FILE', self.log_dir / 'activity.log')]
        for item in self.patches:
            item.start()

    def tearDown(self):
        for item in self.patches:
            item.stop()
        self.temp.cleanup()

    def sources(self):
        return {item['source']: item['lines'] for item in server_logs.logs()['components']}

    def test_supervisor_source_reads_the_service_manager_log(self):
        # Regression: the page read ROOT/myserver.log (manual runs only), so it showed weeks-old lines.
        (self.log_dir / 'supervisor.log').write_text('current supervisor line\n')
        (self.log_dir / 'android-watchdog.log').write_text('[2026-12-15] Android scheduled recovery check started.\n')
        sources = self.sources()
        self.assertEqual([line['line'] for line in sources['supervisor']], ['current supervisor line'])
        self.assertIn('recovery check started', sources['android-watchdog'][0]['line'])

    def test_outages_and_journal_events_are_shown(self):
        state = ReliabilityState(self.log_dir / 'reliability.json')
        state.record_outage("unclean_stop", 1000.0, 2050.0, HEARTBEAT)
        state.record_outage("paused", 3000.0, 3120.0, None)
        state.record_event("WARN", "memory", "memory_pressure", "System memory pressure is warning.")
        sources = self.sources()
        outages = [line['line'] for line in sources['outages']]
        self.assertEqual(len(outages), 2)
        self.assertIn('ERROR 17.5 min: supervisor stopped without a clean shutdown', outages[0])
        self.assertIn('300 MiB RAM free', outages[0])
        self.assertIn('WARN 2.0 min: supervisor paused', outages[1])
        self.assertIn('WARN memory memory_pressure: System memory pressure is warning.', sources['reliability'][0]['line'])

    def test_unreadable_journal_does_not_break_the_page(self):
        (self.log_dir / 'reliability.json').write_text('{not json')
        sources = self.sources()
        self.assertEqual(sources['outages'], [])
        self.assertEqual(sources['reliability'], [])


if __name__ == '__main__':
    unittest.main()
