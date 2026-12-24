from pathlib import Path
import json,sys,os,shutil
ROOT=Path(__file__).resolve().parents[1]
def defaults():
 game=ROOT.parent.parent
 if not (game/'sekiro.exe').exists():game=Path(os.environ.get('SEKIRO_GAME',''))
 bridge=Path(os.getenv('SEKIRO_BRIDGE',ROOT/'runtime/bridge'))
 ready=(ROOT/'runtime/READY').is_file()
 def bundled(path,fallback):
  candidate=ROOT/'runtime'/path;return str(candidate) if ready and candidate.exists() else str(fallback)
 return dict(gameDirectory=str(game),soundDirectories='',soundLanguage='jaj',fevIndexer=str(ROOT/'runtime/audio/fev-index.exe'),python=bundled('python/python.exe',sys.executable),pythonDeps=bundled('python/site-packages',os.getenv('SEKIRO_PYTHON_DEPS',ROOT/'runtime/python/site-packages')),soulsDll=bundled('native/SoulsFormats.dll',game/'ModTool/FLVER_Editor_X2.6/Debug/SoulsFormats.dll'),decoder=str(ROOT/'runtime/decoder/SekiroMotionDecoder.exe'),decoderHost='powershell' if ready else '',schemaTemplate=bundled('schema.hkx',game/'Malevolence/cutscene/s11_02_1480-cutscenebnd-dcx/cut0070/a0000.hkx'),templateBundle=bundled('templates/base.cutscenebnd.dcx',game/'EFmods/cutscene/s11_03_9904.cutscenebnd.dcx'),eventTemplate=bundled('templates/events.mqb',game/'Malevolence/cutscene/s11_02_1480-cutscenebnd-dcx/s11_02_1480.mqb'),bridgeDirectory=str(bridge),powershell=bundled('powershell/pwsh.exe',shutil.which('pwsh') or 'pwsh'),vgmstream=bundled('audio/vgmstream_cmd.exe',game/'ModTool/汉化版dsa/DSAnimStudio-4.9.9[Build 4999]/Res/vgmstream/vgmstream_cmd.exe'))
def configure(values=None):
 c=defaults();file=ROOT/'settings.json'
 if file.exists():c.update(json.loads(file.read_text('utf-8-sig')))
 c.update(values or {})
 for key in ('python','pythonDeps','soulsDll','decoder','schemaTemplate','templateBundle','eventTemplate','powershell','vgmstream','fevIndexer'):
  value=c.get(key,'')
  if value and not Path(value).is_absolute() and ('/' in value or '\\' in value):c[key]=str((ROOT/value).resolve())
 for d in [c.get('pythonDeps'),str(ROOT/'vendor')]:
  if d and d not in sys.path:sys.path.insert(0,d)
 dll=Path(c['gameDirectory'])/'oo2core_6_win64.dll'
 if dll.exists():
  os.environ['SEKIRO_OODLE_DLL']=str(dll)
  try:
   from soulstruct.dcx import oodle
   oodle.LOAD_DLL(str(dll))
  except ImportError:pass
 return c
