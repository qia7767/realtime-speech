"""Collect installed dependency notices without copying local configuration."""
import importlib.metadata as metadata
import json
from pathlib import Path
import shutil
import urllib.request
import av
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'licenses'


def download(url, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=60) as response:
        destination.write_bytes(response.read())


def main():
    OUT.mkdir(exist_ok=True)
    python_notice = Path(sys.base_prefix) / 'LICENSE.txt'
    if python_notice.is_file():
        target = OUT / 'python' / ('Python-' + sys.version.split()[0]) / 'LICENSE.txt'
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(python_notice, target)
    inventory = {'python': [], 'rust': []}
    site = ROOT / '.venv' / 'Lib' / 'site-packages'
    for dist in sorted(metadata.distributions(path=[str(site)]), key=lambda d: d.metadata['Name'].lower()):
        name, version = dist.metadata['Name'], dist.version
        if name.lower() == 'av' and version != av.__version__:
            continue
        inventory['python'].append({'name': name, 'version': version,
            'license': dist.metadata.get('License-Expression') or dist.metadata.get('License') or 'See upstream license',
            'homepage': dist.metadata.get('Home-page') or dist.metadata.get('Project-URL') or ''})
        for item in dist.files or []:
            if not any(word in item.name.lower() for word in ('license', 'copying', 'notice', 'authors')):
                continue
            source = Path(dist.locate_file(item)).resolve()
            if not source.is_file() or not source.is_relative_to(site.resolve()):
                continue
            target = OUT / 'python' / f'{name}-{version}' / str(item).replace('..', '_')
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
    cargo = json.loads((ROOT / 'build' / 'release-cargo-metadata.json').read_text(encoding='utf-8-sig'))
    reachable = {node['id'] for node in cargo['resolve']['nodes']}
    for package in cargo['packages']:
        if package['id'] not in reachable or package['name'] == 'realtime-speech':
            continue
        inventory['rust'].append({key: package.get(key) for key in ('name', 'version', 'license', 'repository')})
        directory = Path(package['manifest_path']).parent
        candidates = [p for p in directory.iterdir() if p.is_file() and p.name.lower().startswith(('license', 'copying', 'notice'))]
        if package.get('license_file'):
            candidates.append(directory / package['license_file'])
        for source in candidates:
            if source.is_file() and source.resolve().is_relative_to(directory.resolve()):
                target = OUT / 'rust' / f"{package['name']}-{package['version']}" / source.name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, target)
    missing = {
        'ctranslate2': 'https://raw.githubusercontent.com/OpenNMT/CTranslate2/v4.9.1/LICENSE',
        'sentencepiece': 'https://raw.githubusercontent.com/google/sentencepiece/v0.2.1/LICENSE',
        'tokenizers': 'https://raw.githubusercontent.com/huggingface/tokenizers/v0.23.3/LICENSE',
        'whisper-models': 'https://raw.githubusercontent.com/openai/whisper/main/LICENSE',
        'CC-BY-4.0': 'https://raw.githubusercontent.com/spdx/license-list-data/main/text/CC-BY-4.0.txt',
        'GPL-3.0': 'https://raw.githubusercontent.com/FFmpeg/FFmpeg/n8.1.3/COPYING.GPLv3',
        'Apache-2.0': 'https://www.apache.org/licenses/LICENSE-2.0.txt',
    }
    for name, url in missing.items():
        target = OUT / 'upstream' / (name + '.txt')
        if not target.exists():
            download(url, target)
    vendor = ROOT / 'build' / 'release-vendor' / 'ffmpeg-n8.1-latest-win64-lgpl-shared-8.1'
    (OUT / 'ffmpeg').mkdir(exist_ok=True)
    shutil.copy2(vendor / 'LICENSE.txt', OUT / 'ffmpeg' / 'LGPL-3.0.txt')
    for directory in (ROOT / 'models').iterdir():
        if (directory / 'README.md').is_file():
            target = OUT / 'models' / directory.name / 'README.md'
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(directory / 'README.md', target)
    (OUT / 'inventory.json').write_text(json.dumps(inventory, indent=2, ensure_ascii=False), encoding='utf-8')
    print('Collected notices:', {kind: len(items) for kind, items in inventory.items()}, flush=True)


if __name__ == '__main__':
    main()
