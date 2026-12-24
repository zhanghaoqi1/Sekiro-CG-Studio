import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from gparam_only import check_links
class StandaloneLinks(unittest.TestCase):
 def setUp(self):
  self.p={'cuts':[{'duration':90}],'actors':[]}
  self.rows=[dict(index=0,id=1001,actor='c9904_0001',selector='Light',start=0,duration=91),dict(index=0,id=1002,start=1,end=90)]
  self.m={'durations':[90],'links':[dict(index=0,actor=a,selector=s,kind='begin',start=t,duration=d,bank=0,id=n,animated=False) for a,s,t,d,n in [('c9904_0001','Light',0,91,1001),('','Dof',1,90,1002)]]}
 def test_match(self):
  self.assertFalse(check_links(self.p,self.rows,self.m))
 def test_wrong_actor(self):
  self.m['links'][0]['actor']='c9904_0000'
  self.assertTrue(check_links(self.p,self.rows,self.m))
 def test_wrong_timing(self):
  self.m['links'][1]['duration']=3
  self.assertTrue(check_links(self.p,self.rows,self.m))
 def test_wrong_bank(self):
  self.m['links'][0]['bank']=1
  self.assertTrue(check_links(self.p,self.rows,self.m))
 def test_missing_track(self):
  self.m['links'].pop()
  self.assertTrue(check_links(self.p,self.rows,self.m))

