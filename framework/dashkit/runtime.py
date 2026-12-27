"""Bounded work per installation. Do not retain any client identifiers."""
from concurrent.futures import Future, TimeoutError
from collections import OrderedDict, deque
from threading import Lock, BoundedSemaphore
from time import monotonic
import math


class Busy(Exception):
    pass


def percentile(values):
    seq = sorted(values)
    return round(1000 * seq[math.ceil(.95 * len(seq))-1], 2) if seq else None


class Runtime:
    def __init__(self, compute, namespace, *, parallel=1, timeout=8, entries=64, ttl=120, cooperative=False):
        self.cooperative = cooperative
        self.compute, self.namespace = compute, namespace
        self.timeout, self.entries, self.ttl = timeout, entries, ttl
        self.slots = BoundedSemaphore(parallel)
        self.lock = Lock()
        self.pending, self.cache = {}, OrderedDict()
        self.durations = deque(maxlen=512)
        self.hits = self.merged = self.errors = self.count = 0

    def observe(self, duration, status):
        with self.lock:
            self.count += 1
            self.errors += int(status >= 400)
            self.durations.append(duration)

    def stats(self):
        with self.lock:
            return dict(requests=self.count, errors=self.errors, p95_ms=percentile(self.durations),
                        inflight=len(self.pending), hits=self.hits, merged=self.merged)

    def query(self, params, cancelled=lambda: False, scope='public'):
        deadline = monotonic() + self.timeout
        def check():
            if cancelled() or monotonic() >= deadline:
                raise Busy()
        check()
        key = self.namespace, scope, tuple(sorted(params.items()))
        with self.lock:
            if key in self.cache:
                expires, result = self.cache.pop(key)
                if expires > monotonic():
                    self.hits += 1
                    self.cache[key] = expires, result
                    return result
            future = self.pending.get(key)
            leader = future is None
            if leader:
                if not self.slots.acquire(False):
                    raise Busy()
                self.pending[key] = future = Future()
            else:
                self.merged += 1
        if not leader:
            while not future.done():
                check()
                try:
                    return future.result(.05)
                except TimeoutError:
                    pass
            return future.result()
        try:
            check()
            result = self.compute(params, check=check) if self.cooperative else self.compute(params)
            check()
            with self.lock:
                self.cache[key] = monotonic() + self.ttl, result
                while len(self.cache) > self.entries:
                    self.cache.popitem(last=False)
            future.set_result(result)
            return result
        except Exception as exc:
            future.set_exception(exc)
            raise
        finally:
            with self.lock:
                self.pending.pop(key, None)
                self.slots.release()