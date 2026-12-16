"""Retain final utterances; coalesce replaceable live previews per source."""
from collections import deque
from threading import Condition


class SpeechWorkQueue:
    def __init__(self):
        self.condition = Condition()
        self.finals = deque()
        self.previews = {}
        self.finalized = {}
        self.closed = False

    def put(self, item):
        with self.condition:
            if item is None:
                self.closed = True
                self.previews.clear()
            elif self.closed:
                raise RuntimeError('Inference queue is closed')
            else:
                mode, source, utterance, *_ = item
                if mode == 'final':
                    self.finals.append(item)
                    self.finalized[source] = max(utterance,self.finalized.get(source,-1))
                    old = self.previews.get(source)
                    if old and old[2] <= utterance:
                        self.previews.pop(source,None)
                elif utterance > self.finalized.get(source,-1):
                    self.previews[source] = item
            self.condition.notify()

    put_nowait = put

    def get(self):
        with self.condition:
            while True:
                if self.finals:
                    return self.finals.popleft()
                if self.previews:
                    return self.previews.pop(next(iter(self.previews)))
                if self.closed:
                    return None
                self.condition.wait()

    def qsize(self):
        with self.condition:
            return len(self.finals)+len(self.previews)
