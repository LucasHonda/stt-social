import importlib.util, io, json, os, pathlib, shutil, subprocess, tarfile, tempfile, unittest
p=pathlib.Path(__file__).resolve().parents[1]/'scripts/editorial-backup.py'
spec=importlib.util.spec_from_file_location('backup',p);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class SnapshotSecurity(unittest.TestCase):
    def archive(self,names):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);path=pathlib.Path(self.temp.name)/'archive.tar'
        with tarfile.open(path,'w') as archive:
            for name,kind in names:
                entry=tarfile.TarInfo(name);entry.size=1
                if kind=='link':entry.type=tarfile.SYMTYPE;entry.linkname='/etc/passwd';entry.size=0
                archive.addfile(entry,None if kind=='link' else io.BytesIO(b'x'))
        return path
    def test_whitelist(self):
        self.assertEqual(module.validate_archive(self.archive([('database.dump','file'),('config/media.env','file'),('state/jobs/x.json','file')]),1024),{'database.dump','config/media.env','state/jobs/x.json'})
    def test_unsafe_paths_and_key(self):
        for name,kind in [('../outside','file'),('/etc/passwd','file'),('config/link','link'),('config/backup-encryption-key','file'),('database.dump','link'),('other/file','file')]:
            with self.subTest(name=name):
                with self.assertRaises(RuntimeError):module.validate_archive(self.archive([('database.dump','file'),(name,kind)]),1024)
    def test_duplicate_and_size(self):
        with self.assertRaises(RuntimeError):module.validate_archive(self.archive([('database.dump','file'),('database.dump','file')]),1024)
        with self.assertRaises(RuntimeError):module.validate_archive(self.archive([('database.dump','file')]),0)
    def test_archive_writer_stops_at_reservation(self):
        output=io.BytesIO();writer=module.BoundedWriter(output,3);writer.write(b'abc')
        with self.assertRaises(RuntimeError):writer.write(b'd')
        self.assertEqual(output.getvalue(),b'abc')
    @unittest.skipUnless(shutil.which('node'),'Node unavailable')
    def test_authenticated_encryption_roundtrip_and_tamper(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);source=root/'source';key=root/'key';cipher=root/'encrypted';clear=root/'clear'
            source.write_bytes(os.urandom(1024*256));key.write_bytes(os.urandom(32))
            def crypto(src,dst,encrypt):
                return subprocess.run(['node','-e',module.NODE],input=json.dumps(dict(input=str(src),output=str(dst),key=str(key),encrypt=encrypt)).encode(),capture_output=True)
            self.assertEqual(crypto(source,cipher,True).returncode,0)
            self.assertEqual(crypto(cipher,clear,False).returncode,0)
            self.assertEqual(source.read_bytes(),clear.read_bytes())
            original=cipher.read_bytes()
            for offset in (8,30,len(original)-1):
                damaged=bytearray(original);damaged[offset]^=1;cipher.write_bytes(damaged)
                self.assertNotEqual(crypto(cipher,root/('bad'+str(offset)),False).returncode,0)
if __name__=='__main__':unittest.main()
