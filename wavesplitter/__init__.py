import sys
sys.dont_write_bytecode = True
from .index import app, main
__all__ = ["app", "main"]
