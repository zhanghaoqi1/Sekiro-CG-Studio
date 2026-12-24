import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from native_gparam import validate_value,validate_overrides
class NativeGparamTest(unittest.TestCase):
 def test_types_and_duplicate_names_use_index_keys(self):
  for t,v in [('Float',1.25),('IntA',3),('BoolB',True),('Float4',dict(X=1,Y=2,Z=3,W=4))]:validate_value(t,v)
  for t,v in [('Float',True),('Float',1e100),('IntA',1.5),('BoolB',1),('Float2',dict(X=1,Y=float('nan')))]:
   with self.assertRaises(ValueError):validate_value(t,v)
 def test_unknown_groups_and_fields_rejected(self):
  data={'groups':[{'key':'light','fields':[{'key':'0','type':'Float'}],'profiles':[{'id':10,'values':{'0':1}}]}]}
  cut={'nativeGparam':{'groups':{'light':{'mode':'override','profileId':10,'values':{'0':2}}}}}
  self.assertEqual(len(validate_overrides({'nativeGparam':data,'cuts':[cut]})),1)
  cut['nativeGparam']['groups']['light']['values']['1']=3
  with self.assertRaises(ValueError):validate_overrides({'nativeGparam':data,'cuts':[cut]})
  with self.assertRaises(ValueError):validate_overrides({'cuts':[cut]})
if __name__=='__main__':unittest.main()
