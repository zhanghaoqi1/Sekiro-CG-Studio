"""Verified import snapshots, independent of the replaceable game/mod bundle."""
from pathlib import Path
import hashlib,re,uuid

def digest(file):return hashlib.sha256(Path(file).read_bytes()).hexdigest()

def freeze_native_source(source,folder,expected_hash=None):
 source=Path(source).resolve();data=source.read_bytes();value=hashlib.sha256(data).hexdigest()
 if expected_hash and value!=expected_hash:raise ValueError('原生源封包副本已被修改，未更改工程的源哈希')
 folder=Path(folder);folder.mkdir(parents=True,exist_ok=True);target=folder/(value+'.cutscenebnd.dcx')
 if target.exists():
  if digest(target)!=value:raise ValueError('原生源封包缓存副本已被修改，请恢复该副本')
 else:
  temporary=folder/(uuid.uuid4().hex+'.tmp')
  try:temporary.write_bytes(data);temporary.replace(target)
  finally:temporary.unlink(missing_ok=True)
 return dict(source=str(target.resolve()),sourceHash=value,originalSource=str(source))

def resolve_native_source(project):
 native=project.get('native') or {};source=Path(native.get('source',''));expected=native.get('sourceHash')
 if not expected:return source.resolve()
 if not re.fullmatch('[0-9a-f]{64}',expected):raise ValueError('原生源封包哈希无效')
 from config import ROOT
 candidates=[source];folders=[source.parent,ROOT/'cache'/expected[:16]/'source',ROOT/'cache/native-sources']
 if project.get('projectFile'):
  file=Path(project['projectFile']);folders.extend([file.parent/(file.stem+'.assets'),file.parent])
 meta=native.get('metadata') or {}
 for entry in [meta.get('mqb'),*[f.get('path') for f in meta.get('files',[])]]:
  if entry:
   parent=Path(entry).parent;folders.extend([parent,parent.parent/'source'])
 for folder in folders:
  for suffix in ['.dcx','.cutscenebnd.dcx',source.suffix]:candidates.append(folder/(expected+suffix))
 seen=set()
 for candidate in candidates:
  candidate=candidate.resolve()
  if candidate in seen:continue
  seen.add(candidate)
  if candidate.is_file() and digest(candidate)==expected:return candidate
 raise ValueError('原生源封包副本缺失或已被修改；请恢复 SHA256 为 '+expected+' 的原封包。当前工程的镜头和动作无需重新制作，不能用游戏目录中的新版封包替换旧资源索引。')
