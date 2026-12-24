"""Build standalone AGPL helper: python build.py --compiler <zig.exe or clang++>."""
import argparse,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--compiler',required=True);a=p.parse_args();root=Path(__file__).resolve().parent
out=root.parents[1]/'runtime/audio/fev-index.exe';out.parent.mkdir(parents=True,exist_ok=True)
cmd=[a.compiler]+(['c++'] if 'zig' in Path(a.compiler).stem.lower() else [])
subprocess.run(cmd+['-std=c++20','-O2','-Isrc','index_main.cpp','src/fmod/fev/fev_reader.cpp','-o',str(out)],cwd=root,check=True)
print(out)
