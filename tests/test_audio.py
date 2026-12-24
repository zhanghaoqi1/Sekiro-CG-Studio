import sys,struct,tempfile,unittest,json,subprocess
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import audio_resolver as audio

class AudioTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.c={'gameDirectory':str(self.root),'vgmstream':'decoder.exe'}
 def tearDown(self):self.tmp.cleanup()
 def bank(self,folder,name):
  p=self.root/folder/'sound'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b'fixture');return p
 def test_sound_type_selects_actual_event_prefix(self):
  for kind,prefix in enumerate('acfopsmvccg'):self.assertEqual(audio.event_name(kind,30205),prefix+'000030205')
  for kind,id in [(99,1),(1,-1),(1,1.2),(True,1),(1,'x')]:
   with self.assertRaises(ValueError):audio.event_name(kind,id)
 def test_overlay_priority_and_configured_directories(self):
  custom=self.root/'custom';custom.mkdir();self.c['soundDirectories']=str(custom)
  mod=self.bank('EFmods','main.fev');self.bank('','main.fev');self.assertEqual(audio.sound_roots(self.c)[0],custom)
  self.assertEqual(audio.effective_files(audio.sound_roots(self.c),'.fev')['main.fev'],mod)
 def test_real_reference_different_wave_name_resolves_from_fev(self):
  fev=self.bank('EFmods','c9904.fev');fsb=self.bank('EFmods','c9904.fsb')
  rows=[{'name':'c990413003','path':'c9904/c9904/c990413003','waves':[{'bank':'c9904','filename':'old/c540001001.wav','index':7}]}]
  with patch.object(audio,'read_fev_index',return_value={'events':rows}):
   result=audio.resolve_event({'soundType':1,'id':990413003},self.c,self.root/'cache')
  self.assertEqual(result['bank'],fsb);self.assertEqual(result['sample'],8);self.assertEqual(result['fev'],fev)
 def test_type5_uses_owner_bank_and_detects_ambiguity_without_owner(self):
  self.bank('EFmods','c9904.fev');self.bank('','c1480.fev');self.bank('EFmods','c9904.fsb');self.bank('','c1480.fsb')
  def read(p,*_):return {'events':[{'name':'s000030205','path':p.stem+'/s000030205','waves':[{'bank':p.stem,'filename':'sample.wav','index':0}]}]}
  with patch.object(audio,'read_fev_index',side_effect=read):
   self.assertEqual(audio.resolve_event({'soundType':5,'id':30205,'character':'c9904'},self.c,self.root/'cache')['bank'].stem,'c9904')
   with self.assertRaisesRegex(ValueError,'多个|歧义'):audio.resolve_event({'soundType':5,'id':30205},self.c,self.root/'cache')
 def test_missing_event_and_bank_are_distinct(self):
  self.bank('','main.fev')
  with patch.object(audio,'read_fev_index',return_value={'events':[]}):
   with self.assertRaisesRegex(ValueError,'事件|ID'):audio.resolve_event({'soundType':1,'id':0},self.c,self.root/'cache')
  with patch.object(audio,'read_fev_index',return_value={'events':[{'name':'c000000001','path':'main/c000000001','waves':[{'bank':'missing','filename':'sample','index':0}]}]}):
   with self.assertRaisesRegex(ValueError,'missing.fsb'):audio.resolve_event({'soundType':1,'id':1},self.c,self.root/'cache')
 def test_fsb_name_parser_rejects_truncated_buffers(self):
  for data in [b'FSB5',b'FSB5'+bytes(56)]:
   with self.assertRaises(ValueError):audio.fsb_names(data)
 def test_declared_bank_overrides_source_folder_and_event_name(self):
  self.bank('','main.fev');fsb=self.bank('','main.fsb')
  data=bytearray(60+8+4+len(b'c000000055\0'));struct.pack_into('<4sIIII',data,0,b'FSB5',1,1,8,4+len(b'c000000055\0'));struct.pack_into('<I',data,68,4);data[72:]=b'c000000055\0';fsb.write_bytes(data)
  index={'banks':['main'],'events':[{'name':'c000000108','path':'main/main/c000000108','waves':[{'bank':'','filename':'bank/ntc_main/c000000055.wav'}]}]}
  with patch.object(audio,'read_fev_index',return_value=index):
   result=audio.resolve_event({'soundType':1,'id':108},self.c,self.root/'cache')
  self.assertEqual(result['bank'],fsb);self.assertEqual(result['sample'],1)
 def test_encrypted_sekiro_bank_names_are_read_without_modifying_input(self):
  plain=bytearray(60+8+4+len(b'voice\0'));struct.pack_into('<4sIIII',plain,0,b'FSB5',1,1,8,4+len(b'voice\0'));struct.pack_into('<I',plain,68,4);plain[72:]=b'voice\0'
  key=b'G0KTrWjS9syqF7vVD6RaVXlFD91gMgkC';reverse=lambda b:int(f'{b:08b}'[::-1],2)
  encrypted=bytes(reverse(v^key[i%len(key)]) for i,v in enumerate(plain));before=bytes(encrypted)
  self.assertEqual(audio.fsb_names(encrypted),['voice']);self.assertEqual(encrypted,before)
 def test_decoder_uses_short_staging_path_for_deep_chinese_cache(self):
  bank=self.bank('','main.fsb');cache=self.root/('长目录'*40)/('another'*12)
  resolution=dict(bank=bank,fev=self.root/'main.fev',sample=1,event='main/c000000108',variants=1,variant=1,layers=1)
  decoder=self.root/'decoder.exe';decoder.write_bytes(b'fake');self.c['vgmstream']=str(decoder)
  def run(args,**kw):
   output=Path(args[args.index('-o')+1]);self.assertFalse(output.is_absolute());self.assertLess(len(str(Path(kw['cwd'])/output)),240);(Path(kw['cwd'])/output).write_bytes(b'RIFF'+bytes(60));return subprocess.CompletedProcess(args,0,'','')
  with patch.object(audio,'resolve_event',return_value=resolution),patch.object(audio.subprocess,'run',side_effect=run):result=audio.preview_audio({},self.c,cache)
  self.assertTrue(Path(result['path']).exists())

if __name__=='__main__':unittest.main()
