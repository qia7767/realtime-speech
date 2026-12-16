import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from speech_work_queue import SpeechWorkQueue


class WorkQueueTest(unittest.TestCase):
    def test_preview_is_replaced_with_latest_audio_and_finals_take_priority(self):
        q=SpeechWorkQueue()
        q.put(('preview',0,1,0,'old'))
        q.put(('preview',0,1,0,'latest'))
        q.put(('final',1,1,0,'other source final'))
        self.assertEqual(q.qsize(),2)
        self.assertEqual(q.get()[4],'other source final')
        self.assertEqual(q.get()[4],'latest')

    def test_final_removes_obsolete_preview_without_losing_confirmed_audio(self):
        q=SpeechWorkQueue()
        for i in range(100):
            q.put(('preview',0,i,0,'preview'))
            q.put(('final',0,i,0,i))
        q.put(('preview',0,0,0,'late obsolete preview'))
        q.put(None)
        self.assertEqual([q.get()[4] for _ in range(100)],list(range(100)))
        self.assertIsNone(q.get())

    def test_shutdown_discards_replaceable_previews_and_keeps_final_order(self):
        q=SpeechWorkQueue()
        q.put(('final',0,1,0,'first'));q.put(('preview',0,2,0,'temporary'));q.put(('final',1,1,0,'second'));q.put(None)
        self.assertEqual(q.get()[4],'first');self.assertEqual(q.get()[4],'second');self.assertIsNone(q.get())


if __name__=='__main__':unittest.main()
