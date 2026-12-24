import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from audio_requirements import runtime_audio_warnings
class AudioRequirements(unittest.TestCase):
 def test_foreign_map_bank_warns_even_when_preview_can_resolve_it(self):
  w=runtime_audio_warnings({'soundType':4,'id':110100104,'map':'m10_00'},{'fev':Path('sound/m11.fev'),'bank':Path('sound/m11.fsb')})
  self.assertTrue(w);self.assertIn('m11',w[0]);self.assertIn('m10',w[0])
 def test_same_map_and_character_bank_are_not_classified_as_foreign_map_banks(self):
  for name in ['m10','c9904','main']:
   self.assertEqual(runtime_audio_warnings({'soundType':1 if name=='c9904' else 4,'id':1,'map':'m10_00'},{'fev':Path(name+'.fev'),'bank':Path(name+'.fsb')}),[])
