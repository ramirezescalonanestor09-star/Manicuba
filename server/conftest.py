"""Hace que pytest encuentre el proyecto Django y sus apps."""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "manicuba.settings.dev")
