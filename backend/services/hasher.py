"""
Hashing Utility — services/hasher.py

Computes deterministic SHA-256 hashes of lecture text to act as cache keys.
"""

import hashlib


def compute_text_hash(text: str) -> str:
    """
    Computes a SHA-256 hash of the input text.
    Handles encoding and normalization to ensure consistent hashes
    for visually identical text (e.g. stripping trailing whitespace).
    """
    if not text:
        return "empty"
        
    normalized = text.strip()
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()
