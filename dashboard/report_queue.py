"""Compatibility name for the shared Dashkit queue and its module settings."""
import sys

if __package__:
    from . import core_bridge  # noqa: F401
else:
    import core_bridge  # noqa: F401

from dashkit import queue

# Preserve the original import and module-level quota overrides.
sys.modules[__name__] = queue
