import copy, unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from export_native import playback_window
class PlaybackWindowTest(unittest.TestCase):
 def test_export_caps_only_the_copy(self):
  p={'cuts':[{'duration':40,'events':[{'start':20,'duration':30},{'start':40,'duration':1}],'camera':{'clips':[{'start':40,'end':100}],'focusClips':[{'start':10,'end':100}]}}]}
  before=copy.deepcopy(p)
  c=playback_window(p)['cuts'][0]
  self.assertEqual(c['events'],[{'start':20,'duration':20}])
  self.assertEqual(c['camera']['clips'],[])
  self.assertEqual(c['camera']['focusClips'][0]['end'],100)
  self.assertEqual(p,before)
