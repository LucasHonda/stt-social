import importlib.util
import json
import pathlib
import sys
import types
import unittest
from unittest import mock

ROOT=pathlib.Path(__file__).parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
try:
    import fcntl
except ImportError:
    # These unit tests never enter the Linux lock boundary.
    sys.modules['fcntl']=types.SimpleNamespace()
spec=importlib.util.spec_from_file_location('media_storage_bridge',ROOT/'scripts/media-storage.py')
bridge=importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

class GroupedStatTests(unittest.TestCase):
    def tool(self,rows):
        tool=bridge.Toolkit.__new__(bridge.Toolkit)
        tool.root='fake:STT-Social'
        tool.run=mock.Mock(side_effect=lambda *args: json.dumps(rows.get(args[1],[])))
        return tool

    def test_many_files_grouped_by_parent_preserve_full_original_rows(self):
        a=dict(Name='a.jpg',Size=12,ModTime='test',Path='a.jpg',MimeType='image/jpeg')
        b=dict(Name='b.jpg',Size=20,Path='b.jpg')
        c=dict(Name='c.mp4',Size=40,Path='c.mp4')
        rows={'fake:STT-Social/inbox/photos':[a,b], 'fake:STT-Social/inbox/videos':[c]}
        tool=self.tool(rows)
        paths=['inbox/photos/a.jpg','inbox/photos/b.jpg','inbox/photos/absent.jpg','inbox/videos/c.mp4']
        grouped=bridge.stat_many(tool,paths)
        self.assertEqual(grouped,{'inbox/photos/a.jpg':a,'inbox/photos/b.jpg':b,'inbox/photos/absent.jpg':None,'inbox/videos/c.mp4':c})
        self.assertEqual(tool.run.call_count,2)
        tool.run.assert_any_call('lsjson','fake:STT-Social/inbox/photos','--files-only','--max-depth','1')
        old=self.tool(rows)
        self.assertEqual(grouped,{p:old.stat(p) for p in paths})
        self.assertEqual(old.run.call_count,4)

    def test_500_files_in_one_parent_need_one_listing(self):
        rows=[dict(Name=str(i)+'.jpg',Size=i+1)for i in range(500)]
        tool=self.tool({'fake:STT-Social/library/trip':rows})
        result=bridge.stat_many(tool,['library/trip/'+r['Name']for r in rows])
        self.assertEqual(len(result),500)
        self.assertEqual(tool.run.call_count,1)

    def test_missing_parent_and_root_file_match_stat_contract(self):
        tool=self.tool({})
        tool.run=mock.Mock(side_effect=bridge.StorageError('missing',3))
        self.assertEqual(bridge.stat_many(tool,['missing/a','missing/b','rootfile']),{'missing/a':None,'missing/b':None,'rootfile':None})
        self.assertEqual(tool.run.call_count,2)
        tool.run.assert_any_call('lsjson',tool.root,'--files-only','--max-depth','1')

    def test_duplicate_requested_name_rejected_code6_unrelated_duplicates_ignored(self):
        tool=self.tool({'fake:STT-Social/library':[dict(Name='a'),dict(Name='a'),dict(Name='b')]})
        self.assertEqual(bridge.stat_many(tool,['library/b']),{'library/b':dict(Name='b')})
        with self.assertRaises(bridge.StorageError)as caught:bridge.stat_many(tool,['library/a'])
        self.assertEqual(caught.exception.code,6)
        with self.assertRaises(bridge.StorageError)as old:tool.stat('library/a')
        self.assertEqual(old.exception.code,caught.exception.code)

    def test_auth_failure_propagates_unchanged(self):
        tool=self.tool({});error=bridge.StorageError('authentication rejected',5)
        tool.run=mock.Mock(side_effect=error)
        with self.assertRaises(bridge.StorageError)as caught:bridge.stat_many(tool,['library/a','library/b'])
        self.assertIs(caught.exception,error)
        self.assertEqual(tool.run.call_count,1)

    def test_all_paths_validated_before_network_and_empty_input(self):
        tool=self.tool({})
        with self.assertRaises(bridge.StorageError):bridge.stat_many(tool,['library/good','library/../secret'])
        tool.run.assert_not_called()
        self.assertEqual(bridge.stat_many(tool,[]),{})

if __name__=='__main__':unittest.main()
