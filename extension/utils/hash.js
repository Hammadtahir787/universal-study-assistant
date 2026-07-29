/**
 * SHA-256 Hashing Utility
 * Uses the Web Crypto API (available in extension contexts) to compute
 * deterministic hashes of lecture text for cache key generation.
 */

/**
 * Compute SHA-256 hash of a text string.
 * @param {string} text - The text to hash
 * @returns {Promise<string>} Hex-encoded SHA-256 hash
 */
export async function computeHash(text) {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
