import copy,json,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
from config import configure
configure()
import numpy as np
import cg_motion as cg

class CGMotionTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
  self.root=Path(self.temp.name);self.source=self.root/'scene.hkx';self.source.write_bytes(b'untouched source')
  self.sk=dict(names=['Root','Arm'],parents=[-1,0],referencePose=[[0,0,0,0,0,0,1,1,1,1],[0,2,0,0,0,0,1,1,1,1]],floatSlots=['face'])
  self.data=np.tile(np.array(self.sk['referencePose'],dtype='<f4'),(5,1,1));self.data[:,0,0]=np.arange(5)+100
  self.track=dict(name='c0000_0000',skeleton=self.sk,samples=self.data,floats=np.zeros((5,1)),fps=24,duration=4/24)
  self.patcher=patch.object(cg,'CACHE_ROOT',self.root/'cache');self.patcher.start();self.addCleanup(self.patcher.stop)
 def scan(self):
  with patch('hkx_scene.read_scene',return_value=[self.track]):return cg.scan_cg_motions(str(self.source),{})
 def test_standalone_scan_without_camera_then_inclusive_extract(self):
  cat=self.scan();clip=cat['clips'][0];self.assertEqual(clip['frames'],5);self.assertTrue(clip['warnings']);self.assertNotIn('samples',clip)
  a=cg.extract_cg_motion(cat['token'],clip['id'],1,3)
  self.assertEqual(a['animation']['fps'],24);self.assertEqual(a['animation']['frames'],3)
  np.testing.assert_array_equal(np.fromfile(a['animation']['dataPath'],dtype='<f4').reshape(3,2,10),self.data[1:4])
  self.assertEqual(self.source.read_bytes(),b'untouched source');self.assertEqual(a['sourceRange'],[1,3])
 def test_reordered_bones_mapping_preserves_target_and_root_world(self):
  cat=self.scan();target=copy.deepcopy(self.sk);target['names']=['Arm','Root'];target['parents']=[1,-1];target['referencePose']=[self.sk['referencePose'][1],self.sk['referencePose'][0].copy()];target['referencePose'][1][0]=900
  before=copy.deepcopy(target);a=cg.extract_cg_motion(cat['token'],cat['clips'][0]['id'],0,4,target)
  self.assertEqual(target,before);self.assertEqual(a['skeleton'],before)
  np.testing.assert_array_equal(np.fromfile(a['animation']['dataPath'],dtype='<f4').reshape(5,2,10),self.data[:,[1,0]])
 def test_incompatible_reference_or_hierarchy_refused(self):
  cat=self.scan()
  for change in ['reference','parent','rotation']:
   target=copy.deepcopy(self.sk)
   if change=='reference':target['referencePose'][1][1]+=1
   elif change=='parent':target['parents'][1]=-1
   else:target['referencePose'][0][3]=.3
   with self.assertRaises(ValueError):cg.extract_cg_motion(cat['token'],cat['clips'][0]['id'],0,2,target)
 def test_opaque_never_gets_reference_pose_fallback(self):
  self.track.update(samples=None,opaque=True,diagnostic='codec unavailable',animationType='hkaOpaque')
  cat=self.scan();clip=cat['clips'][0];self.assertTrue(clip['previewUnavailable'])
  with self.assertRaisesRegex(ValueError,'codec unavailable'):cg.extract_cg_motion(cat['token'],clip['id'],0,2)
 def test_bounds_token_and_cached_path_validated(self):
  cat=self.scan();clip=cat['clips'][0]
  for start,end in [(-1,2),(3,2),(0,5),(0,2.5),(False,2)]:
   with self.assertRaises(ValueError):cg.extract_cg_motion(cat['token'],clip['id'],start,end)
  with self.assertRaises(ValueError):cg.extract_cg_motion('../escape',clip['id'],0,2)
  index=cg.CACHE_ROOT/cat['token']/'catalog.json';doc=json.loads(index.read_text('utf8'));doc['clips'][0]['asset']['animation']['dataPath']=str(self.source);index.write_text(json.dumps(doc),'utf8')
  with self.assertRaises(ValueError):cg.extract_cg_motion(cat['token'],clip['id'],0,2)
 def test_nonfinite_samples_rejected(self):
  self.data[0,0,0]=float('nan')
  with self.assertRaises(ValueError):self.scan()
 def test_scene_helpers_and_props_are_not_character_motion_candidates(self):
  self.track['name']='d3000_0200'
  self.assertEqual(self.scan()['clips'],[])
 def test_bundle_uses_baked_world_root_and_keeps_catalog_separate(self):
  from assets import save_asset
  source=self.root/'source.cutscenebnd.dcx';source.write_bytes(b'bundle')
  def bundle(path,folder,settings):
   asset=dict(id='asset',character='c0000',skeleton=self.sk,animation=dict(fps=24,frames=5))
   save_asset(asset,self.data,folder/'poses')
   return dict(assets={'asset':asset},actors=[dict(id='actor',resourceName='c0000_0000',label='Actor')],cuts=[dict(name='cut0070',actors={'actor':dict(assetId='asset')})],anchor=[999,999,999])
  with patch('worker.bundle_project',side_effect=bundle):cat=cg.scan_cg_motions(source,{})
  clip=cat['clips'][0];self.assertEqual(clip['cutName'],'cut0070')
  a=cg.extract_cg_motion(cat['token'],clip['id'],0,4)
  np.testing.assert_array_equal(np.fromfile(a['animation']['dataPath'],dtype='<f4').reshape(5,2,10),self.data)
 def test_cached_pose_corruption_refused(self):
  cat=self.scan();folder=cg.CACHE_ROOT/cat['token'];doc=json.loads((folder/'catalog.json').read_text('utf8'))
  path=Path(doc['clips'][0]['asset']['animation']['dataPath']);path.write_bytes(b'wrong')
  with self.assertRaises(ValueError):cg.extract_cg_motion(cat['token'],cat['clips'][0]['id'],0,2)
 def test_tampered_cache_bone_count_rejected_before_file_read(self):
  cat=self.scan();folder=cg.CACHE_ROOT/cat['token'];index=folder/'catalog.json';doc=json.loads(index.read_text('utf8'))
  doc['clips'][0]['asset']['animation']['frames']=True;index.write_text(json.dumps(doc),'utf8')
  with self.assertRaisesRegex(ValueError,'帧数'):cg.extract_cg_motion(cat['token'],cat['clips'][0]['id'],0,2)
 def test_worker_dispatch_ignores_untrusted_cache_override(self):
  import worker
  with patch('hkx_scene.read_scene',return_value=[self.track]):cat=worker.handle(dict(command='scanCGMotions',path=str(self.source),cache=str(self.root/'untrusted')), {})
  a=worker.handle(dict(command='extractCGMotion',token=cat['token'],clipId=cat['clips'][0]['id'],start=0,end=1),{})
  self.assertTrue(Path(a['animation']['dataPath']).is_relative_to(cg.CACHE_ROOT))

if __name__=='__main__':unittest.main()
