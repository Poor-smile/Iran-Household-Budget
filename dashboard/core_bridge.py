"""Source checkout and self-contained releases share one versioned Dashkit core."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
CORE = ROOT.parent / "framework"
if (CORE / "dashkit" / "__init__.py").is_file() and str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import dashkit

VERSION = dashkit.__version__
