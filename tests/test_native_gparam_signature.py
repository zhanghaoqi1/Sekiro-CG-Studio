import unittest,sys,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from export_native import scene_signature
class NativeGparamSignature(unittest.TestCase):
 def test_environment_and_display_tracks_patch_without_opaque_animation_rebuild(self):
  p=dict(fps=30,cgId=10000030,map='m10_00',anchor=[0,0,0],actors=[],assets={},cuts=[dict(id='c',name='cut0010',duration=30,actors={},camera={},events=[dict(id='e',kind='sound',start=1,duration=1,trackId='sound')])])
  q=copy.deepcopy(p);q['nativeGparam']={'source':{'sha256':'source'}};q['cuts'][0]['nativeGparam']={'groups':{'Tone Map[Yebis]':{'mode':'override','profileId':10,'values':{'0':2}}}};q['cuts'][0]['events'][0]['trackId']='another-display-track'
  self.assertEqual(scene_signature(p),scene_signature(q))
  q['cuts'][0]['events'][0]['start']=3
  self.assertNotEqual(scene_signature(p),scene_signature(q))
if __name__=='__main__':unittest.main()
