import datetime
import importlib.util
import pathlib
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location('scheduler', ROOT / 'live' / 'scheduler.py')
scheduler = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scheduler)

spec = importlib.util.spec_from_file_location('cutter', ROOT / 'shorts' / 'cutter.py')
cutter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cutter)


class SchedulerTests(unittest.TestCase):
    def test_force_bypasses_schedule(self):
        st = dict(scheduler.DEFAULT)
        go, shift, reason = scheduler.decide(datetime.datetime(2026, 12, 1, 9), st, force=True)
        self.assertTrue(go)
        self.assertEqual(shift, 0)
        self.assertEqual(reason, 'forced')

    def test_recent_live_blocks_another_live(self):
        st = dict(scheduler.DEFAULT, last_live_date='2026-11-30')
        go, _, _ = scheduler.decide(datetime.datetime(2026, 12, 1, 2), st)
        self.assertFalse(go)

    def test_matching_slot_allows_live(self):
        st = dict(scheduler.DEFAULT, live_count=0)
        go, shift, _ = scheduler.decide(datetime.datetime(2026, 12, 1, 2), st)
        self.assertTrue(go)
        self.assertGreaterEqual(shift, 0)
        self.assertLessEqual(shift, 1800)


class VideoPlanningTests(unittest.TestCase):
    def sample_state(self):
        events = [
            {'type': 'crash', 't': 900},
            {'type': 'trending', 't': 1800},
            {'type': 'glitch', 't': 2700},
            {'type': 'mission_finish', 't': 4200},
        ]
        return {'minutes': 90, 'video_offset': 6, 'events': events,
                'game': 'bike', 'city': 'sylhet', 'topics': ['test topic']}

    def test_shorts_plan_has_valid_clip_windows(self):
        state = self.sample_state()
        plans = cutter.plan_shorts(state, 5)
        self.assertEqual(len(plans), 5)
        for item in plans:
            self.assertGreaterEqual(item['start'], 0)
            self.assertGreater(item['dur'], 0)
            self.assertLess(item['start'] + item['dur'], state['minutes'] * 60 + 30)

    def test_long_plan_is_target_length(self):
        pieces = cutter.plan_long(self.sample_state())
        total = sum(duration for _, _, duration in pieces)
        self.assertGreaterEqual(total, 20 * 60)
        self.assertLessEqual(total, 25 * 60)


if __name__ == '__main__':
    unittest.main()
