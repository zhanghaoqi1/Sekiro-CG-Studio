import sys,json,tempfile,unittest,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from native_source import freeze_native_source,resolve_native_source

class NativeSourceTests(unittest.TestCase):
 def test_frozen_import_survives_repeated_game_source_replacement(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);original=r/'game.cutscenebnd.dcx';original.write_bytes(b'original binder')
   native=freeze_native_source(original,r/'cache');p={'native':native}
   for i in range(3):
    original.write_bytes(f'game iteration {i}'.encode())
    self.assertEqual(resolve_native_source(p).read_bytes(),b'original binder')
   self.assertEqual(native['originalSource'],str(original.resolve()))
 def test_legacy_changed_source_recovers_only_exact_portable_copy(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);old=b'original';h=hashlib.sha256(old).hexdigest();source=r/'game.dcx';source.write_bytes(b'new game')
   assets=r/'edit.assets';assets.mkdir();saved=assets/(h+'.dcx');saved.write_bytes(old)
   p={'projectFile':str(r/'edit.scgproj'),'native':{'source':str(source),'sourceHash':h}}
   self.assertEqual(resolve_native_source(p),saved.resolve());self.assertEqual(source.read_bytes(),b'new game')
   saved.write_bytes(b'also changed')
   with self.assertRaisesRegex(ValueError,'修改|缺失'):resolve_native_source(p)
 def test_snapshot_corruption_is_not_accepted_or_hash_rebased(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);source=r/'game.dcx';source.write_bytes(b'original');n=freeze_native_source(source,r/'cache');expected=n['sourceHash'];Path(n['source']).write_bytes(b'corrupt');source.unlink()
   with self.assertRaises(ValueError):resolve_native_source({'native':n})
   self.assertEqual(n['sourceHash'],expected)

