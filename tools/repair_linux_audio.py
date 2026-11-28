"""Put the locally built LGPL FFmpeg libraries beside PyAV with relative RPATHs."""
import os
from pathlib import Path
import shutil
import site
import subprocess

ROOT=Path(__file__).resolve().parents[1]
source=ROOT/'build/linux-audio/ffmpeg/lib'
packages=Path(site.getsitepackages()[0])
target=packages/'av.libs'
if target.exists():
    raise RuntimeError('An existing av.libs directory was retained; uninstall the vendor PyAV wheel before repairing')
target.mkdir()
for library in source.glob('*.so*'):
    dest=target/library.name
    if library.is_symlink():dest.symlink_to(os.readlink(library))
    else:shutil.copy2(library,dest)
patchelf=shutil.which('patchelf') or str(Path(os.sys.executable).parent/'patchelf')
extensions=list((packages/'av').rglob('*.so'))+[p for p in target.glob('*.so*') if not p.is_symlink()]
for extension in extensions:
    relative=os.path.relpath(target,extension.parent)
    rpath='$ORIGIN' if relative=='.' else '$ORIGIN/'+relative
    subprocess.run([patchelf,'--set-rpath',rpath,str(extension)],check=True)
print('Repaired PyAV extensions and LGPL FFmpeg libraries:',len(extensions))
