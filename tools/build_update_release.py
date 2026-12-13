"""Package application updates, reusing immutable model assets from the first release."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tarfile
from build_release import ROOT, archive, digest


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app',type=Path,required=True)
    parser.add_argument('--version',required=True)
    parser.add_argument('--linux',action='store_true')
    args=parser.parse_args()
    app=args.app.resolve()
    destination=ROOT/'releases/archive'/('v'+args.version)
    if not destination.resolve().is_relative_to((ROOT/'releases/archive').resolve()):parser.error('version must stay within releases/archive')
    if (destination/'release-manifest.json').exists():parser.error('Completed release retained; use a new version')
    metadata=destination/('linux-assets.json' if args.linux else 'windows-assets.json')
    if metadata.exists():parser.error('Platform assets already exist; use a new version or inspect the partial build')
    destination.mkdir(parents=True,exist_ok=True)
    binary='realtime-speech' if args.linux else 'realtime-speech.exe'
    files=[(app/binary,Path(binary))]
    directories=['worker']+(['runtime'] if args.linux else [])
    for name in directories:
        files.extend((p,p.relative_to(app)) for p in (app/name).rglob('*') if p.is_file() or p.is_symlink())
    if args.linux:files.append((app/'RealtimeSpeech.sh',Path('RealtimeSpeech.sh')))
    for name in ['README.md','LICENSE','THIRD_PARTY_NOTICES.md','MODEL_SOURCES.md']:
        files.append((ROOT/name,Path(name)))
    files.extend((p,p.relative_to(ROOT)) for name in ['docs','licenses'] for p in (ROOT/name).rglob('*') if p.is_file())
    if args.linux:
        # Retain notices for the actual Linux Python, native, and Rust dependencies.
        files.extend((p,p.relative_to(app)) for p in (app/'licenses').rglob('*') if p.is_file())
    unique={str(relative): (source,relative) for source,relative in files}
    files=list(unique.values())
    for source,relative in files:
        if 'models'==relative.parts[0] or relative.name=='app-config.json' or any(x in relative.parts for x in ['exports','.cache']):
            raise RuntimeError('Private data or weights in program package: '+str(relative))
        if not source.exists():raise RuntimeError('Missing input: '+str(source))
    if args.linux:
        target=destination/f'RealtimeSpeech-v{args.version}-arch-linux-x64.tar.gz'
        if target.exists():raise RuntimeError('Existing archive retained: '+str(target))
        with tarfile.open(target,'w:gz',compresslevel=5,dereference=False) as output:
            for source,relative in files:
                if source.is_symlink() and not source.resolve().is_relative_to(app):raise RuntimeError('External symlink: '+str(source))
                output.add(source,arcname='RealtimeSpeech/'+relative.as_posix(),recursive=False)
        with tarfile.open(target) as output:
            for entry in output:
                if entry.isfile():
                    stream=output.extractfile(entry)
                    while stream.read(1024*1024):pass
        results=[{'name':target.name,'size':target.stat().st_size,'sha256':digest(target)}]
    else:
        cpu=[(source,relative) for source,relative in files if relative.parts[:3]!=('worker','_internal','nvidia')]
        results=[archive(destination/f'RealtimeSpeech-v{args.version}-windows-x64-cpu.zip',cpu),archive(destination/f'RealtimeSpeech-v{args.version}-windows-x64.zip',files)]
    (destination/('linux-assets.json' if args.linux else 'windows-assets.json')).write_text(json.dumps(results,indent=2),encoding='utf-8')
    for item in results:print(json.dumps(item),flush=True)


if __name__=='__main__':main()
