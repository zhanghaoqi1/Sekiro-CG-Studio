import sys,unittest,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from export_native import scene_signature
class NativeCueSignature(unittest.TestCase):
 def test_portable_source_relocation_does_not_force_opaque_hkx_rebuild(self):
  p=dict(fps=30,cgId=10000030,map='m10_00',anchor=[0,0,0],actors=[],assets={},cuts=[dict(id='c',name='cut0010',duration=30,actors={},camera={},events=[dict(id='e',kind='sound',start=1,duration=1,native=dict(timeline=7,disposition=0,fields={'seId':1},template=dict(dataPath='old.mqb',dataHash='a'*64)))])])
  q=copy.deepcopy(p);q['cuts'][0]['events'][0]['native']['template']['dataPath']='portable/assets/new.mqb'
  self.assertEqual(scene_signature(p),scene_signature(q))
