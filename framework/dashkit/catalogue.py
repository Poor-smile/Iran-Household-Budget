"""Report registration for products with domain-specific forms and calculations.

Only product-supplied public records go into the wizard. Callbacks and context
(e.g. readers, thresholds and private storage paths) stay in the worker.
"""
from copy import deepcopy
from types import MappingProxyType


class ReportCatalogue:
    """Bind the form, preflight, calculation, layout and printer for each ID.

    decode(raw) returns (id, fields). validate(fields, context, spec) returns
    a product-specific selection. The queue retains only the canonical string
    returned by preflight. Re-validate that string when claiming a saved job.
    """

    def __init__(
        self, records, calculators, *, decode, validate, preflight, layout, render,
    ):
        specs = {}
        for record in records:
            key = record["id"]
            if type(key) not in (int, str) or not key or key in specs:
                raise ValueError("Invalid or duplicate report ID")
            reason = record.get("reason", "")
            if not isinstance(reason, str) or (reason and not reason.strip()):
                raise ValueError("Invalid availability reason")
            if reason and "preset" in record:
                raise ValueError("Unavailable report cannot have a preset")
            specs[key] = deepcopy(record)
        missing = {k: v["reason"] for k, v in specs.items() if v.get("reason")}
        supported = specs.keys() - missing.keys()
        if not specs or supported != set(calculators) or not all(
            callable(fn) for fn in calculators.values()
        ):
            raise ValueError("Calculator coverage does not match the report catalogue")
        self._specs = specs
        self.calculators = MappingProxyType(dict(calculators))
        self.missing = MappingProxyType(missing)
        self._decode = decode
        self._validate = validate
        self._preflight = preflight
        self._layout = layout
        self._render = render

    def records(self):
        return deepcopy(self._specs)

    def manifest(self, metadata=None):
        data = dict(metadata or {})
        active = [k for k in self._specs if k in self.calculators]
        if data.setdefault("supported", active) != active or data.setdefault(
            "missing", dict(self.missing)
        ) != self.missing:
            raise ValueError("Inconsistent report manifest")
        data["reports"] = list(self.records().values())
        return data

    def _selection(self, raw, context):
        key, fields = self._decode(raw)
        if key not in self.calculators:
            raise ValueError(self.missing.get(key, "گزارشی از فهرست انتخاب کنید."))
        return key, self._validate(fields, context, deepcopy(self._specs[key]))

    def parse(self, raw, context):
        return self._selection(raw, context)[1]

    def checked(self, raw, context, *, suggest=False):
        selection = self.parse(raw, context)
        return self._preflight(selection, context, suggest=suggest)

    def layout(self, raw, context):
        key, selection = self._selection(raw, context)
        result = self.calculators[key](selection, context)
        return self._layout(selection, result, context)

    def build(self, raw, context):
        return self._render(self.layout(raw, context))
