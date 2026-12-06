import importlib.util
import pathlib
import tempfile
import unittest
from unittest import mock
import json
import subprocess

spec = importlib.util.spec_from_file_location('storage', pathlib.Path(__file__).parents[1] / 'scripts/storage.py')
storage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storage)


class SafetyTests(unittest.TestCase):
    def test_interrupted_atomic_ledger_write_preserves_previous_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger=pathlib.Path(tmp)/'reservations.json';ledger.write_text('{"original":1}')
            with mock.patch.object(storage.os,'replace',side_effect=OSError('simulated interrupted rename')):
                with self.assertRaises(OSError):storage.atomic_json(ledger,{'replacement':2})
            self.assertEqual(json.loads(ledger.read_text()),{'original':1})

    def test_phase0_cleanup_preserves_reserved_worker_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);(root/'processing/job-one').mkdir(parents=True)
            media=root/'processing/job-one/input';media.write_bytes(b'keep')
            tool=storage.Toolkit.__new__(storage.Toolkit);tool.cache=root;tool.receipts=root/'receipts.json';tool.verify=mock.Mock()
            tool.receipts.write_text(json.dumps({'processing/job-one/input':{'remote':'library/input','size':4,'sha256':storage.digest(media)}}))
            (root/'reservations.json').write_text(json.dumps({'job-one':{'directory':'processing/job-one','bytes':100}}))
            self.assertEqual(tool.cleanup(),{'removed':[]});self.assertTrue(media.exists());tool.verify.assert_not_called()

    def test_missing_remote_parent_is_absent_not_upload_failure(self):
        tool=storage.Toolkit.__new__(storage.Toolkit);tool.root='stt-mega:STT-Social'
        tool.run=mock.Mock(side_effect=storage.StorageError('not found',3))
        self.assertIsNone(tool.stat('rendered/reels/new-job/reel.mp4'))

    def test_reserved_capacity_cannot_be_reallocated(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            (root/'config').mkdir();(root/'cache/processing/job-one').mkdir(parents=True)
            (root/'config/reservations.json').write_text(json.dumps({'job-one':{'bytes':80,'directory':'processing/job-one'}}))
            tool=storage.Toolkit.__new__(storage.Toolkit)
            tool.base=root;tool.cache=root/'cache';tool.limit=100;tool.minimum=50
            with mock.patch.object(storage.shutil,'disk_usage',return_value=type('Disk',(),{'free':1000})()):
                with self.assertRaises(storage.StorageError):tool.capacity(21)
                with mock.patch.dict(storage.os.environ,{'STT_STORAGE_JOB_ID':'job-one'}):tool.capacity(70)

    def test_remote_paths(self):
        for value in ('../personal', '/personal', 'a/../b', 'a//b', 'a\\b', '.', 'a\x00b'):
            with self.subTest(value=value), self.assertRaises(storage.StorageError):
                storage.safe_relative(value)
        self.assertEqual(storage.safe_relative('inbox/photos/Itália 2027 #1.jpg'), 'inbox/photos/Itália 2027 #1.jpg')

    def test_cache_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            (root / 'escape').symlink_to(root.parent, target_is_directory=True)
            with self.assertRaises(storage.StorageError):
                storage.cache_path(root, 'escape/file')

    def test_limits(self):
        storage.check_limits(10, 20, 100, 40, 50)
        for args in ((21, 20, 100, 40, 50), (10, 20, 59, 40, 50)):
            with self.assertRaises(storage.StorageError):
                storage.check_limits(*args)

    def test_verification_rejects_symlinked_scratch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            cache=root/'cache'; cache.mkdir()
            (cache/'downloads').symlink_to(root,target_is_directory=True)
            source=cache/'source'; source.write_bytes(b'data')
            tool=storage.Toolkit.__new__(storage.Toolkit)
            tool.cache=cache
            tool.root='stt-mega:STT-Social'
            tool.stat=mock.Mock(return_value={'Size':4})
            tool.capacity=mock.Mock()
            tool.run=mock.Mock(side_effect=lambda command, remote, target: target.write_bytes(b'data'))
            tool.log=mock.Mock()
            with self.assertRaises(storage.StorageError):
                tool.verify(source,'inbox/test')
            tool.run.assert_not_called()

    def test_cleanup_requires_matching_receipt(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / 'file'
            p.write_bytes(b'new content')
            self.assertFalse(storage.receipt_matches(p, {'sha256': 'wrong', 'size': p.stat().st_size}))
            self.assertTrue(storage.receipt_matches(p, {'sha256': storage.digest(p), 'size': p.stat().st_size}))

    def test_retry_and_timeout_are_bounded(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            (root/'config').mkdir(); (root/'logs').mkdir()
            (root/'config/storage.json').write_text(json.dumps(dict(cacheLimitBytes=40,minimumFreeBytes=50,remote='stt-mega',remoteRoot='STT-Social',transfers=2)))
            with mock.patch.dict(storage.os.environ, {'STT_STORAGE_BASE':str(root)}):
                tool=storage.Toolkit()
            with mock.patch.object(storage.subprocess,'run',side_effect=subprocess.TimeoutExpired('rclone',1)) as run, mock.patch.object(storage.time,'sleep') as sleep, mock.patch.object(tool,'log'):
                with self.assertRaises(storage.StorageError) as failure:
                    tool.run('lsjson','stt-mega:STT-Social')
                self.assertEqual(failure.exception.code,5)
                self.assertEqual(run.call_count,3)
                self.assertIn(mock.call(3.1),sleep.call_args_list)
                self.assertIn(mock.call(6.2),sleep.call_args_list)

    def test_scoped_cleanup_does_not_touch_other_receipts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            tool=storage.Toolkit.__new__(storage.Toolkit)
            tool.cache=root
            tool.receipts=root/'receipts.json'
            other=root/'other'; other.write_bytes(b'keep')
            receipt=dict(size=4,sha256=storage.digest(other),remote='inbox/other')
            tool.receipts.write_text(json.dumps({'other':receipt}))
            tool.verify=mock.Mock()
            self.assertEqual(tool.cleanup(only=['test-owned']),{'removed':[]})
            self.assertTrue(other.exists())
            tool.verify.assert_not_called()


if __name__ == '__main__':
    unittest.main()
