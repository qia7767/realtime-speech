"""Reject GPL video-codec / nonfree vendor builds in public portable packages.

The PyPI PyAV wheel may contain x264/x265 even when avcodec_license() reports
LGPL. Check both the reported build flags and the actual bundled DLL names.
"""
import ctypes
import json
from pathlib import Path

import av


def verify():
    directory = Path(av.__file__).resolve().parent.parent / 'av.libs'
    candidates = list(directory.glob('avcodec*.dll')) + list(directory.glob('libavcodec*.so*'))
    if not candidates:
        raise RuntimeError('No bundled FFmpeg avcodec library found; build the LGPL PyAV wheel first')
    forbidden = [p.name for p in directory.iterdir() if any(x in p.name.lower() for x in ('x264', 'x265'))]
    library = ctypes.CDLL(str(candidates[0]))
    library.avcodec_license.restype = ctypes.c_char_p
    library.avcodec_configuration.restype = ctypes.c_char_p
    license_name = library.avcodec_license().decode()
    configuration = library.avcodec_configuration().decode()
    if forbidden or '--enable-gpl' in configuration or '--enable-nonfree' in configuration or not license_name.startswith('LGPL'):
        raise RuntimeError('Public build requires an LGPL FFmpeg build without x264/x265: ' + ', '.join(forbidden))
    return {'pyav': av.__version__, 'ffmpeg': av.ffmpeg_version_info, 'license': license_name, 'configuration': configuration}


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
