"""Pytest configuration — adds service paths to sys.path."""

import sys
import os

# Allow imports from service1/ and service2/ without installing them
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "service1"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "service2"))
