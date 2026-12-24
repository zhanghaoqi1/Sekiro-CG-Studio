import copy, hashlib, shutil, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import audio_transfer as transfer

GAME=Path('D:/Game/Sekiro')
class AudioTransferTests(unittest.TestCase):
 def test_native_event_and_compressed_waves_append_preserves_originals(self):
  c={'gameDirectory':str(GAME)}
  with tempfile.TemporaryDirectory() as folder:
   cache=Path(folder)/'cache';out=Path(folder)/'export'
   e={'id':'cue','kind':'sound','soundType':4,'resourceId':110100104,'owner':None}
   payload={'kind':'sound','data':{'event':e},'source':{'map':'m11_02'},'actors':[]}
   snap=transfer.snapshot_audio(payload,c,cache)
   self.assertIn('audioDependency',snap['data']['event'])
   dependency=snap['data']['event']['audioDependency']
   self.assertTrue(dependency['banks'])
   portable=copy.deepcopy(dependency)
   for slot in [portable['fev'],*portable['banks']]:
    target=Path(folder)/(slot['dataHash']+Path(slot['dataPath']).suffix);shutil.copyfile(slot['dataPath'],target);slot['dataPath']=str(target)
   preview=transfer.resolve_snapshot(dict(id=110100104,soundType=4,audioDependency=portable))
   self.assertEqual(preview['sample'],191);self.assertEqual(preview['variants'],1)
   # Isolate the target from imports installed during interactive game testing.
   target_bank=Path(folder)/'target';target_bank.mkdir()
   for extension in ('fev','fsb'):shutil.copyfile(GAME/f'sound/m10.{extension}',target_bank/f'm10.{extension}')
   c={**c,'soundDirectories':[str(target_bank)]}
   p={'map':'m10_00','actors':[],'cuts':[{'name':'cut0010','events':[snap['data']['event']]}]}
   before=(target_bank/'m10.fev').read_bytes()
   compiled,report=transfer.prepare_project_audio(p,c,cache,out)
   self.assertEqual(e['resourceId'],110100104)
   self.assertEqual(compiled['cuts'][0]['events'][0]['soundType'],4)
   self.assertEqual(report['transferredEvents'],1)
   original=transfer.Fev(before);final=transfer.Fev((out/'sound/m10.fev').read_bytes())
   self.assertEqual(len(final.events),len(original.events)+1)
   for a,b in zip(original.events,final.events):self.assertEqual(a['raw'],b['raw'])
   self.assertEqual((target_bank/'m10.fev').read_bytes(),before)
   old=transfer.Fsb((target_bank/'m10.fsb').read_bytes());new=transfer.Fsb((out/'sound/m10.fsb').read_bytes())
   self.assertEqual(new.rows[:len(old.rows)],old.rows)
   self.assertGreater(len(new.rows),len(old.rows))
   self.assertTrue(report['readback']['importedCompressedPayloadHashesExact'])
   self.assertEqual(transfer.sha(new.rows[report['waves'][0]['targetSample']][3]),report['waves'][0]['compressedSha256'])
   # Identical dependencies in another cue share the allocated event and waves.
   p['cuts'][0]['events'].append(copy.deepcopy(p['cuts'][0]['events'][0]))
   _,again=transfer.prepare_project_audio(p,c,cache,Path(folder)/'again')
   self.assertEqual(again['transferredEvents'],1)
   self.assertEqual((out/'sound/m10.fev').read_bytes(),(Path(folder)/'again/sound/m10.fev').read_bytes())
   self.assertEqual((out/'sound/m10.fsb').read_bytes(),(Path(folder)/'again/sound/m10.fsb').read_bytes())
   # A subsequent export using the previous result as its effective map bank
   # reuses the embedded provenance instead of appending the same sound again.
   _,reused=transfer.prepare_project_audio(p,{**c,'soundDirectories':[str(out/'sound')]},cache,Path(folder)/'reused')
   self.assertEqual(reused['transferredEvents'],0);self.assertEqual(reused['reusedEvents'],1)
   self.assertEqual((out/'sound/m10.fev').read_bytes(),(Path(folder)/'reused/sound/m10.fev').read_bytes())
   self.assertEqual((out/'sound/m10.fsb').read_bytes(),(Path(folder)/'reused/sound/m10.fsb').read_bytes())
   # The first allocation is occupied by another imported event: allocate the
   # next ID while preserving that already installed import and all old waves.
   other={'map':'m10_00','cuts':[{'events':[{'id':'other','kind':'sound','resourceId':110100105,'soundType':4}]}]}
   allocated,collision=transfer.prepare_project_audio(other,{**c,'soundDirectories':[str(out/'sound')]},cache,Path(folder)/'collision')
   self.assertEqual(allocated['cuts'][0]['events'][0]['resourceId'],100999902)
   self.assertEqual(collision['transferredEvents'],1)
 def test_tampered_snapshot_fails_before_export(self):
  with tempfile.TemporaryDirectory() as folder:
   c={'gameDirectory':str(GAME)};root=Path(folder)
   snap=transfer.snapshot_audio({'data':{'kind':'sound','soundType':4,'resourceId':110100104},'source':{'map':'m11_02'}},c,root)
   snap['data']['audioDependency']['fev']['dataHash']='0'*64
   p={'map':'m10_00','cuts':[{'events':[snap['data']]}]}
   with self.assertRaisesRegex(ValueError,'哈希'):transfer.prepare_project_audio(p,c,root,root/'out')
   self.assertFalse((root/'out/sound').exists())
 def test_placeholder_copy_has_no_missing_dependency_error(self):
  p={'kind':'batch','data':{'items':[{'payload':{'kind':'sound','data':{'event':{'kind':'sound','resourceId':0}}}}]}}
  self.assertEqual(transfer.snapshot_audio(p,{},Path('cache')),p)
 def test_legacy_known_fields_are_recovered_only_in_compile_copy(self):
  native={'timeline':7,'disposition':0,'fields':{'seType':1,'seId':0,'dmypolyId':-1,'slotNo':-1}}
  p={'cuts':[{'events':[{'id':'legacy','kind':'sound','resourceId':0,'soundType':1,'dummy':-1,'slot':-1,'native':native}]}]}
  result,report=transfer.prepare_project_audio(p,{},Path('cache'),Path('unused'))
  self.assertNotIn('native',result['cuts'][0]['events'][0]);self.assertEqual(p['cuts'][0]['events'][0]['native'],native);self.assertEqual(report['recoveredLegacyCues'],['legacy'])
  native['fields']['unknownFlag']=1
  result,report=transfer.prepare_project_audio(p,{},Path('cache'),Path('unused'))
  self.assertIn('native',result['cuts'][0]['events'][0]);self.assertEqual(report['recoveredLegacyCues'],[])
 def test_same_map_snapshot_keeps_existing_event_and_sample_counts(self):
  with tempfile.TemporaryDirectory() as folder:
   c={'gameDirectory':str(GAME)};root=Path(folder)
   snap=transfer.snapshot_audio({'data':{'kind':'sound','soundType':4,'resourceId':100009901},'source':{'map':'m10_00'}},c,root)
   p={'map':'m10_00','cuts':[{'events':[snap['data']]}]}
   result,report=transfer.prepare_project_audio(p,c,root,root/'out')
   self.assertEqual(result['cuts'][0]['events'][0]['resourceId'],100009901)
   self.assertEqual(report['transferredEvents'],0);self.assertEqual(report['reusedEvents'],1)
   self.assertEqual(report['readback']['originalEvents'],report['readback']['finalEvents'])
   self.assertEqual(report['readback']['originalSamples'],report['readback']['finalSamples'])
