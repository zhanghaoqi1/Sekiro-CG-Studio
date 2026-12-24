import unittest,sys,struct
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
from config import configure
configure()
from hkx_scene import read_scene
class RealSplineFloatTests(unittest.TestCase):
 def test_original_camera_float_and_motion_are_decoded(self):
  folder=ROOT/'work/storyboard-moyuan/wolf_donors/s11_02_0010/bundle/native'
  for filename,frames,fov in [('0003.hkx',217,0.432830810546875),('0007.hkx',235,0.9012711644172668)]:
   with self.subTest(file=filename):
    tracks=read_scene(folder/filename);camera=next(t for t in tracks if t['name'].startswith('cam'))
    self.assertEqual(camera['samples'].shape,(frames,1,10));self.assertEqual(camera['floats'].shape,(frames,1));self.assertTrue(np.isfinite(camera['samples']).all());self.assertTrue(np.isfinite(camera['floats']).all())
    self.assertAlmostEqual(float(camera['floats'][0,0]),fov,places=6)
    self.assertTrue(np.all(camera['floats']==camera['floats'][0]));self.assertGreater(np.ptp(camera['samples'][:,0,:3],axis=0).max(),.01)
class SplineBlockTests(unittest.TestCase):
 def test_static_floats_do_not_shift_transform_payload_and_use_shared_boundary(self):
  from spline_scene import decode_spline_scene
  def block(value):return bytes([0x45,0,0,0,3,0,0,0])+struct.pack('<f',value)+bytes(4)
  samples,floats=decode_spline_scene(block(1)+block(2),1,1,6,4,8,[0,16],[8,8])
  np.testing.assert_array_equal(floats[:,0],[1,1,1,2,2,2]);np.testing.assert_array_equal(samples[:,:,3:7],np.tile([0,0,0,1],(6,1,1)))
 def test_truncation_and_unknown_flags_are_not_silently_guessed(self):
  from spline_scene import decode_spline_scene
  with self.assertRaises(ValueError):decode_spline_scene(bytes([0x45,0,0,0,3,0,0,0]),1,1,2,4,8,[0],[8])
  with self.assertRaises(NotImplementedError):decode_spline_scene(bytes([0x45,0,0,0,255,0,0,0])+bytes(8),1,1,2,4,8,[0],[8])
if __name__=='__main__':unittest.main()
