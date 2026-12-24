import sys,unittest,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from export_native import scene_signature
class NestedActionSignatureTests(unittest.TestCase):
 def project(self):
  return dict(fps=30,cgId=11039999,map='m11_03',anchor=[0,0,0],actors=[dict(id='a',resourceName='c1000_0000')],assets={key:dict(skeleton=dict(names=['root'],parents=[-1],referencePose=[[0,0,0,0,0,0,1,1,1,1]]),animation=dict(fps=30,frames=2,dataHash=key+'-hash')) for key in ['primary','nested']},cuts=[dict(id='cut',name='cut0010',duration=30,actors=dict(a=dict(assetId='primary',clips=[dict(assetId='nested',start=10,end=20,speed=1)])),camera={},events=[])])
 def test_nested_clip_animation_binary_changes_prevent_unchanged_passthrough(self):
  p=self.project();other=copy.deepcopy(p);other['assets']['nested']['animation']['dataHash']='new-hash'
  self.assertNotEqual(scene_signature(p),scene_signature(other))
 def test_nested_clip_speed_keys_are_part_of_export_signature(self):
  p=self.project();other=copy.deepcopy(p);other['cuts'][0]['actors']['a']['clips'][0]['speedKeys']=[dict(frame=10,value=0)]
  self.assertNotEqual(scene_signature(p),scene_signature(other))
if __name__=='__main__':unittest.main()
