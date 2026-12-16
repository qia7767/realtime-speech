"""Real local HTTP transfers: ranges, thread limits, pause/resume and recovery."""
import hashlib
import http.server
import json
from pathlib import Path
import re
import sys
import tempfile
import threading
import time
import unittest
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from model_download import install, Cancelled
from model_transfer import DownloadControl


class TransferTest(unittest.TestCase):
    def setUp(self):
        output = ROOT / 'build-temp/transfer-check'
        output.mkdir(parents=True, exist_ok=True)
        self.root = Path(tempfile.mkdtemp(prefix='fixture-', dir=output))
        self.data = bytes(range(256)) * (48 * 1024)
        self.lock = threading.Lock()
        self.requests = []
        self.active = self.maximum = 0
        self.etag = '"fixture-1"'
        self.range_support = True
        self.bad_range = False
        owner = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                header = self.headers.get('Range', '')
                match = re.fullmatch(r'bytes=(\d+)-(\d*)', header)
                ranged = owner.range_support and match
                a = int(match[1]) if ranged else 0
                b = int(match[2]) if ranged and match[2] else len(owner.data)-1
                with owner.lock:
                    owner.requests.append((a,b,self.headers.get('If-Range')))
                    owner.active += 1
                    owner.maximum = max(owner.maximum,owner.active)
                try:
                    self.send_response(206 if ranged else 200)
                    if ranged:
                        wrong = owner.bad_range and b-a>1
                        self.send_header('Content-Range', f'bytes {a+int(wrong)}-{b}/{len(owner.data)}')
                    self.send_header('ETag',owner.etag)
                    self.send_header('Content-Length',str(b-a+1))
                    self.end_headers()
                    for i in range(a,b+1,64*1024):
                        self.wfile.write(owner.data[i:min(i+64*1024,b+1)])
                        self.wfile.flush()
                        time.sleep(.002)
                except (BrokenPipeError,ConnectionError):
                    pass
                finally:
                    with owner.lock:
                        owner.active -= 1
            def log_message(self,*_):pass

        self.server = http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
        port = self.server.server_port
        class Local:
            def open(self,request,timeout):
                return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
                    urllib.request.Request(f'http://127.0.0.1:{port}/weights',headers=dict(request.header_items())),timeout=timeout)
        self.opener = Local()
        self.model = {'directory':'faster-whisper-test','repo':'test/model','revision':'pinned','license':'MIT',
            'files':[{'name':'model.bin','size':len(self.data),'sha256':hashlib.sha256(self.data).hexdigest()}]}

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        # Retain fixtures in build-temp; the task archives test caches to trash.

    def run_install(self,threads=4,control=None,events=None):
        events = events if events is not None else []
        cancel = control.cancel if control else threading.Event()
        install(self.model,self.root,'huggingface',cancel,events.append,self.opener,threads=threads,control=control)
        return events

    def test_ranges_use_requested_threads_and_verify_whole_file(self):
        events = self.run_install(2)
        self.assertEqual((self.root/self.model['directory']/'model.bin').read_bytes(),self.data)
        self.assertGreaterEqual(self.maximum,2)
        self.assertTrue(all(e['threads']<=2 for e in events if e['phase']=='downloading'))
        self.assertTrue(any(e.get('transport')=='range' and e.get('threads')==2 for e in events))
        self.assertTrue(all(e['configured_threads']==2 for e in events))
        self.assertEqual(events[-1]['phase'],'completed')
        self.assertEqual(events[-1]['received'],len(self.data))
        self.assertFalse(list((self.root/'.downloads').rglob('*.segments')))

    def test_unsupported_ranges_and_invalid_headers_fall_back_honestly(self):
        self.range_support = False
        events = self.run_install(8)
        self.assertTrue(all(e['threads']==1 for e in events if e['phase']=='downloading'))
        self.assertEqual((self.root/self.model['directory']/'model.bin').read_bytes(),self.data)
        self.range_support = True
        self.bad_range = True
        self.model['directory']='bad-range-model'
        events = self.run_install(4)
        self.assertTrue(any(e.get('fallback') for e in events))
        self.assertEqual((self.root/self.model['directory']/'model.bin').read_bytes(),self.data)

    def test_pause_resume_keeps_same_task_and_progress(self):
        events=[];control=DownloadControl(threading.Event(),events.append,2);errors=[]
        def work():
            try:self.run_install(2,control,events)
            except Exception as e:errors.append(e)
        thread=threading.Thread(target=work);thread.start()
        deadline=time.monotonic()+5
        while self.maximum<2 and time.monotonic()<deadline:time.sleep(.005)
        control.command('pause');time.sleep(.15)
        count=len(events);self.assertEqual(events[-1]['phase'],'paused');time.sleep(.15)
        self.assertEqual(len(events),count)
        self.assertFalse((self.root/self.model['directory']).exists())
        control.command('resume');thread.join(15)
        self.assertFalse(thread.is_alive());self.assertEqual(errors,[])
        self.assertEqual(events[-1]['phase'],'completed')

    def test_paused_range_fallback_does_not_start_another_connection(self):
        self.range_support=False
        events=[];control=DownloadControl(threading.Event(),events.append,4);base=self.opener;calls=[]
        class PausingSource:
            def open(self,request,timeout):
                response=base.open(request,timeout)
                calls.append(request)
                if len(calls)==1:control.command('pause')
                return response
        self.opener=PausingSource();errors=[]
        def work():
            try:self.run_install(4,control,events)
            except Exception as e:errors.append(e)
        thread=threading.Thread(target=work);thread.start()
        deadline=time.monotonic()+5
        while not control.paused and time.monotonic()<deadline:time.sleep(.005)
        time.sleep(.1);self.assertEqual(len(calls),1)
        control.command('resume');thread.join(15)
        self.assertFalse(thread.is_alive());self.assertEqual(errors,[])

    def test_cancelled_segments_resume_with_changed_thread_limit(self):
        control=DownloadControl(threading.Event(),threads=2);events=[]
        def progress(value):
            events.append(value)
            if value['phase']=='downloading' and value['received']>=256*1024:control.command('cancel')
        control.emit=progress
        with self.assertRaises(Cancelled):self.run_install(2,control,events)
        self.assertFalse((self.root/self.model['directory']).exists())
        self.assertTrue(any(p.stat().st_size for p in (self.root/'.downloads').rglob('*.part')))
        self.requests.clear();events=self.run_install(4)
        # Cancellation may land inside a segment or just after one completes.
        # Either case must reuse cached bytes instead of fetching the whole file.
        self.assertLess(sum(b-a+1 for a,b,etag in self.requests if etag),len(self.data))
        self.assertEqual((self.root/self.model['directory']/'model.bin').read_bytes(),self.data)
        self.assertTrue(all(e['configured_threads']==4 for e in events))

    def test_invalid_thread_limit_does_not_create_download_files(self):
        for threads in (0,9,1.5,True):
            with self.assertRaises(ValueError):self.run_install(threads)
        self.assertFalse((self.root/'.downloads').exists())


if __name__=='__main__':unittest.main()
