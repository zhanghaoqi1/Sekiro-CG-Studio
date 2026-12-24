import sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
from config import configure
configure()
from hkx_scene import read_scene
class QuantizedImportTests(unittest.TestCase):
 def setUp(self):
  self.fixture=ROOT/'work/error25/0000.hkx'
  if not self.fixture.exists():self.skipTest('需要本机实际 s11_02_0100 原版资源')
 def test_unknown_codec_reports_type_not_bare_object_index(self):
  with self.assertRaisesRegex(ValueError,'hkaQuantizedAnimation'):read_scene(self.fixture)
 def test_opaque_import_preserves_skeleton_and_never_fakes_pose_samples(self):
  tracks=read_scene(self.fixture,allow_opaque=True);opaque=[t for t in tracks if t.get('opaque')]
  self.assertTrue(opaque)
  for track in opaque:self.assertIsNone(track['samples']);self.assertTrue(track['skeleton']['names']);self.assertEqual(track['animationType'],'hkaQuantizedAnimation')
