"""Cross-check report registration, blocked outputs and the common worker."""
import unittest
from unittest.mock import patch

from dashboard import report_jobs, report_queue, report_service
from dashkit import queue
from dashkit.catalogue import ReportCatalogue


class Registry(unittest.TestCase):
    def test_inventory_and_queue(self):
        registry = report_jobs.registry()
        self.assertIsInstance(registry, ReportCatalogue)
        self.assertIs(report_queue, queue)
        self.assertIs(report_service.report_queue.ReportQueue, queue.ReportQueue)
        self.assertEqual(list(registry.records()), list(range(1, 146)))
        self.assertEqual(registry.calculators.keys(), report_jobs.engine.SUPPORTED)
        self.assertEqual(registry.missing, report_jobs.engine.MISSING)
        self.assertEqual(len(registry.calculators), 138)
        old = dict(report_jobs.engine.manifest(), reports=report_jobs._records())
        self.assertEqual(
            report_service.encode(report_jobs.manifest()), report_service.encode(old)
        )

    def test_unavailable_reports_cannot_reach_worker(self):
        blocked = {50, 135, 140, 142, 143, 144, 145}
        registry = report_jobs.registry()
        self.assertEqual(registry.missing.keys(), blocked)
        for key in blocked:
            self.assertNotIn("preset", registry.records()[key])
            for fn in (registry.parse, registry.checked, registry.layout, registry.build):
                with self.subTest(key=key, method=fn.__name__):
                    with self.assertRaises(ValueError) as err:
                        fn(f"id={key}&years=1403", None)
                    self.assertEqual(str(err.exception), registry.missing[key])

    def test_second_product(self):
        # Same pipeline with non-numeric IDs, a different form and a private
        # dependency; no budget/household data should enter this result.
        opts = dict(
            decode=lambda raw: (raw.split("=")[0], int(raw.split("=")[1])),
            validate=lambda n, ctx, spec: min(n, spec["max"]),
            preflight=lambda n, ctx, suggest: {"ok": True} if suggest else f"peak={n}",
            layout=lambda selection, result, ctx: f"{result} MW".encode(),
            render=lambda body: b"test:" + body,
        )
        records = [{"id": "peak", "max": 7}, {"id": "later", "reason": "Not ready"}]
        funcs = {"peak": lambda n, ctx: sum(ctx["private"][:n])}
        registry = ReportCatalogue(records, funcs, **opts)
        ctx = {"private": [40, 90]}
        public = registry.manifest()
        self.assertEqual(public["supported"], ["peak"])
        self.assertNotIn("private", str(public))
        public["reports"][0]["max"] = 1
        self.assertEqual(registry.checked("peak=9", ctx), "peak=7")
        self.assertEqual(registry.checked("peak=9", ctx, suggest=True), {"ok": True})
        self.assertEqual(registry.build("peak=2", ctx), b"test:130 MW")
        for bad, callbacks in [
            (records, {}),
            (records + records, funcs),
            (records, {**funcs, "later": funcs["peak"]}),
            (records, {"peak": None}),
            ([records[0], dict(records[1], preset={})], funcs),
        ]:
            with self.assertRaises(ValueError):
                ReportCatalogue(bad, callbacks, **opts)
        with self.assertRaises(ValueError):
            registry.manifest({"supported": []})
        with self.assertRaises(ValueError):
            registry.checked("later=1", ctx)

    def test_preflight_validates_duplicates_before_dispatch(self):
        with patch.object(report_jobs.engine, "compute") as compute:
            for raw in ("id=61&id=61", "id=146", "id=bad", "id=0"):
                with self.subTest(raw=raw), self.assertRaises(ValueError):
                    report_jobs.build(raw, None)
            compute.assert_not_called()


if __name__ == "__main__":
    unittest.main()
