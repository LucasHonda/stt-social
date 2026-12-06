import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('source_mount_storage',pathlib.Path(__file__).parents[1]/'scripts/storage.py');storage=importlib.util.module_from_spec(spec);spec.loader.exec_module(storage)
class SourceMountTests(unittest.TestCase):
 def tool(self):
  tool=storage.Toolkit.__new__(storage.Toolkit);tool.root='mega:STT-Social';tool.cfg={'remote':'mega'};tool.source_mounts={'library/external/italia':'Italia','library/external/camera':'Itália GoPro'};return tool
 def test_read_only_aliases_keep_accents_and_do_not_change_other_paths(self):
  tool=self.tool();self.assertEqual(tool.remote('library/external/italia/IMG_1.HEIC'),'mega:Italia/IMG_1.HEIC');self.assertEqual(tool.remote('library/external/camera'),'mega:Itália GoPro');self.assertEqual(tool.remote('library/photos/a.jpg'),'mega:STT-Social/library/photos/a.jpg');self.assertEqual(tool.remote('library/external/italia-other/file'),'mega:STT-Social/library/external/italia-other/file')
 def test_uploads_and_traversal_rejected_before_local_or_remote_access(self):
  tool=self.tool()
  with self.assertRaisesRegex(storage.StorageError,'read.only'):tool.upload('missing','library/external/italia/a.jpg')
  with self.assertRaises(storage.StorageError):tool.remote('library/external/italia/../outside')
if __name__=='__main__':unittest.main()
