import unittest,tempfile,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from assets import wolf_model_parts
class ModelImportTests(unittest.TestCase):
 def test_wolf_uses_four_body_parts_and_prefers_companion_mod(self):
  with tempfile.TemporaryDirectory() as d:
   game=Path(d);(game/'parts').mkdir();(game/'EFmods/parts').mkdir(parents=True)
   for name in ['fc_m_0200','am_m_9000','bd_m_9000','lg_m_9000']:(game/'parts'/(name+'.partsbnd.dcx')).write_bytes(b'x')
   mod=game/'EFmods/parts/bd_m_9000.partsbnd.dcx';mod.write_bytes(b'mod')
   found=wolf_model_parts(game/'EFmods/chr/c0000.chrbnd.dcx',{'gameDirectory':str(game)})
   self.assertEqual(len(found),4);self.assertIn(mod,found)
 def test_explicit_parts_do_not_require_unused_default_files(self):
  with tempfile.TemporaryDirectory() as d:self.assertEqual(wolf_model_parts(Path(d)/'chr/c0000.chrbnd.dcx',{'gameDirectory':d},{'fc_','am_','bd_','lg_'}),[])
 def test_missing_wolf_parts_report_error(self):
  with tempfile.TemporaryDirectory() as d:
   with self.assertRaisesRegex(ValueError,'部件'):wolf_model_parts(Path(d)/'chr/c0000.chrbnd.dcx',{'gameDirectory':d})
if __name__=='__main__':unittest.main()
