import sys,unittest,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from assets import validate_skeleton, motion_asset, protect_output
import json,numpy as np
class AssetTests(unittest.TestCase):
 def test_native_signature_compares_numeric_values_not_json_spelling(self):
  from export_native import scene_signature
  p=dict(fps=30,cgId=11039999,map='m11_03',anchor=[0,0,0],actors=[],cuts=[],assets={})
  other=dict(p,fps=30.0,anchor=[0.0,0.0,0.0])
  self.assertEqual(scene_signature(p),scene_signature(other))
 def test_ground_import_does_not_punch_holes_by_dropping_faces(self):
  from worker import handle
  with tempfile.TemporaryDirectory() as d:
   source=Path(d)/'ground.npz';faces=np.tile([[0,1,2]],(250001,1));np.savez(source,vertices=[[0,0,0],[1,0,0],[0,0,1]],faces=faces)
   result=handle(dict(command='importGround',path=str(source),cache=d),{})
   self.assertEqual(result['indices'],750003)
 def test_flver2_indices_are_global_not_palette_offsets(self):
  from assets import resolve_skin_indices
  self.assertEqual(resolve_skin_indices(np.array([[30,0,0,0]]),np.array([30]),False).tolist(),[[30,0,0,0]])
  self.assertEqual(resolve_skin_indices(np.array([[0,0,0,0]]),np.array([30]),True)[0,0],30)
 def test_camera_quaternion_is_json_serializable(self):
  from worker import qmul
  self.assertIsInstance(json.dumps(qmul(np.array([0,0,0,1],dtype=np.float32),[0,0,0,1])),str)
 def test_changed_native_template_is_rejected_before_export(self):
  from export_native import validate_native_source
  with tempfile.TemporaryDirectory() as d:
   f=Path(d)/'template.dcx';f.write_bytes(b'changed')
   with self.assertRaisesRegex(ValueError,'改变|修改'):validate_native_source({'native':{'source':str(f),'sourceHash':'0'*64}})
 def test_dynamic_nonhumanoid_tracks_and_rest_fill(self):
  bones=[dict(name=f'b{i}',parent=-1 if i in (0,3) else i-1,translation=[i,0,0],rotation=[0,0,0,1],scale=[1,1,1]) for i in range(7)]
  d=dict(skeleton=dict(bones=bones),frameCount=2,frameRate=60,trackBoneIndices=[2],frames=[[dict(translation=[10,0,0],rotation=[0,0,0,1],scale=[1,1,1])]]*2,rootMotion=None)
  a,data=motion_asset(d,'beast');self.assertEqual(len(a['skeleton']['names']),7);self.assertEqual(data.shape,(2,7,10));self.assertEqual(data[0,2,0],10);self.assertEqual(data[0,6,0],6)
 def test_cyclic_skeleton_rejected(self):
  with self.assertRaisesRegex(ValueError,'循环|cycle'):validate_skeleton(dict(names=['a','b'],parents=[1,0],referencePose=[[0]*10]*2))
 def test_protects_source_and_active_mod(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'data.hkx';p.write_bytes(b'x')
   with self.assertRaises(ValueError):protect_output(p,[p])
   with self.assertRaises(ValueError):protect_output(Path(d)/'EFmods'/'x.hkx',[],game=Path(d))
if __name__=='__main__':unittest.main()
