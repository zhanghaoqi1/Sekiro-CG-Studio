import unittest,sys,json,base64,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from native_dof import validate_profile,verify_snapshot,allocate_profile_ids,validate_references
class NativeDofTest(unittest.TestCase):
 def test_rejects_wrong_types_ranges_and_nonfinite(self):
  v={'Enable':True,'UseCameraFocus':True,'Lens F':8.,'Av (絞り値)':1.,'FilmSize(mm)':.024,'NearEnd':0.,'NearStart':10.,'FarStart':100.,'FarEnd':200.,'FocusDist':100.,'LinearCoCFactorNear':1.,'LinearCoCFactorFar':1.}
  validate_profile(v)
  for patch in [{'Lens F':0.},{'FarStart':300.},{'Enable':1},{'FocusDist':float('nan')},{'Lens F':1e100},{'Lens F':1e-100},{'ApertureShape':2**40}]:
   with self.subTest(patch=patch),self.assertRaises(ValueError):validate_profile(dict(v,**patch))
 def test_verified_snapshot_is_self_contained_and_tampering_fails(self):
  b=b'GPARAM test';s=dict(bytesBase64=base64.b64encode(b).decode(),sha256=hashlib.sha256(b).hexdigest());self.assertEqual(verify_snapshot(s),b)
  s['bytesBase64']=base64.b64encode(b'changed').decode()
  with self.assertRaises(ValueError):verify_snapshot(s)
 def test_source_replacement_rejects_missing_inherited_and_end_ids(self):
  with self.assertRaises(ValueError):validate_references([{'bank':0,'id':1000,'kind':'begin'}],{10,20})
  with self.assertRaises(ValueError):validate_references([{'bank':0,'id':20,'kind':'end'}],{10})
  validate_references([{'bank':1,'id':1000,'kind':'begin'}],{10})
 def test_each_shot_gets_a_free_id(self):self.assertEqual(allocate_profile_ids([10,20,1000,1002],3),[1001,1003,1004])
if __name__=='__main__':unittest.main()
