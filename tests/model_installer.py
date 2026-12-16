"""Exercise installation, cancellation/resume and integrity with local HTTP fixtures."""
import hashlib
import http.server
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import threading
import unittest
import urllib.request
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from model_download import install, Cancelled
from model_catalog import CATALOG


class InstallerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.contents = {'model.bin': b'voice-test' * 90000, 'config.json': b'{"model":1}', 'tokenizer.json': b'{}'}
        cls.ranges = []
        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                data = cls.contents[self.path.rsplit('/', 1)[-1]]
                offset = int(self.headers.get('Range', 'bytes=0-')[6:-1]);cls.ranges.append(offset)
                self.send_response(206 if offset else 200)
                if offset:self.send_header('Content-Range', f'bytes {offset}-{len(data)-1}/{len(data)}')
                self.send_header('Content-Length', str(len(data)-offset));self.end_headers()
                try:self.wfile.write(data[offset:])
                except (ConnectionError, BrokenPipeError):pass
            def log_message(self, *_):pass
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1',0), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close()

    def model(self):
        return {'directory':'faster-whisper-test','repo':'test/model','revision':'abc','license':'MIT',
                'files':[{'name':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()} for name,data in self.contents.items() if not name.endswith('.gz')]}

    def opener(self, cancel=None):
        port=self.server.server_port
        class Local:
            def open(self, request, timeout):
                url='http://127.0.0.1:'+str(port)+'/'+request.full_url.rsplit('/',1)[-1]
                response=urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request(url,headers=dict(request.header_items())),timeout=timeout)
                if cancel:
                    read=response.read
                    def cancelled_read(size):
                        data=read(size);cancel.set();return data
                    response.read=cancelled_read
                return response
        return Local()

    def test_install_and_resume_preserves_existing_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);model=self.model();cancel=threading.Event();events=[]
            (root/model['directory']).mkdir();(root/model['directory']/'user-note.txt').write_text('keep')
            with self.assertRaises(Cancelled):install(model,root,'huggingface',cancel,events.append,self.opener(cancel))
            self.assertEqual((root/model['directory']/'user-note.txt').read_text(),'keep')
            cancel.clear();install(model,root,'huggingface',cancel,events.append,self.opener())
            self.assertEqual((root/model['directory']/'model.bin').read_bytes(),self.contents['model.bin'])
            self.assertTrue(any(offset>0 for offset in self.ranges))
            self.assertEqual(list((root/'.install-backups').glob('*/user-note.txt'))[0].read_text(),'keep')
            self.assertEqual(events[-1]['phase'],'completed')

    def test_bad_checksum_never_replaces_existing_directory(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);model=self.model();model['files'][0]['sha256']='0'*64
            target=root/model['directory'];target.mkdir();(target/'model.bin').write_bytes(b'existing')
            with self.assertRaisesRegex(ValueError,'checksum'):install(model,root,'huggingface',threading.Event(),lambda _:None,self.opener())
            self.assertEqual((target/'model.bin').read_bytes(),b'existing')

    def test_archive_uses_only_verified_flat_filenames(self):
        with tempfile.TemporaryDirectory() as folder:
            data=io.BytesIO()
            with tarfile.open(fileobj=data,mode='w:gz') as archive:
                for name,content in list(self.contents.items()):
                    if name.endswith('.gz'):continue
                    member=tarfile.TarInfo('../../outside/'+name);member.size=len(content);archive.addfile(member,io.BytesIO(content))
            raw=data.getvalue();self.contents['archive.tar.gz']=raw
            model=self.model();model['archive']=True;model['extracted']=model['files'];model['files']=[{'name':'archive.tar.gz','size':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}]
            root=Path(folder)/'models';install(model,root,'mirror',threading.Event(),lambda _:None,self.opener())
            self.assertEqual((root/model['directory']/'model.bin').read_bytes(),self.contents['model.bin'])
            self.assertFalse((Path(folder)/'outside').exists())

    def test_catalog_matches_native_manifest(self):
        path=Path(__file__).resolve().parents[1]/'model-download-catalog.json'
        self.assertEqual(CATALOG,json.loads(path.read_text()))
        self.assertEqual(len(CATALOG),10)
        for item in CATALOG.values():
            self.assertEqual(len(item['revision']),40)
            self.assertTrue(all(file.get('sha256') or file.get('git_sha1') for file in item['files']))


if __name__=='__main__':unittest.main()
