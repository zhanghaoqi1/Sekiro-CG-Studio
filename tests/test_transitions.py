import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from transitions import transition_rows,read_transitions
class TransitionTests(unittest.TestCase):
 def test_native_absolute_and_cut(self):
  self.assertEqual(transition_rows({'mode':'cut'},100),[])
  self.assertIsNone(transition_rows(None,100))
 def test_custom_and_hold(self):
  self.assertEqual(transition_rows({'mode':'custom','blackIn':10,'fadeIn':20,'fadeOut':15,'blackOut':5},100),[{'kind':'hold','start':0,'duration':10},{'kind':'in','start':10,'duration':20},{'kind':'out','start':80,'duration':15},{'kind':'hold','start':95,'duration':5}])
 def test_full_black(self):
  self.assertEqual(transition_rows(dict(mode='custom',blackIn=60),60),[dict(kind='hold',start=0,duration=60)])
  d=dict(ResourceIndex=0,StartFrame=0,Duration=60,CustomData=[dict(Name=n,Value=0xff000000) for n in ('beginFadeCol','endFadeCol')])
  m=dict(Resources=[dict(Unk48=17)],Cuts=[dict(Timelines=[dict(Dispositions=[d])])])
  self.assertEqual(read_transitions(m,0)['native'],transition_rows(dict(mode='custom',blackOut=60),60))
 def test_invalid(self):
  for t in [{'mode':'x'},{'mode':'custom','fadeIn':-1},{'mode':'custom','blackIn':100,'fadeIn':1}]:
   with self.assertRaises(ValueError):transition_rows(t,100)
if __name__=='__main__':unittest.main()
