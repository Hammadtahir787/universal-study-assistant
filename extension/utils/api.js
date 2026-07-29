/**
 * Backend API Client
 * Handles all HTTP communication with the FastAPI backend.
 * All calls go through the service worker to avoid CORS issues from content scripts.
 */

const API_BASE = 'http://localhost:8000/api';

/**
 * Generic POST request to the backend API.
 * @param {string} endpoint - API endpoint path (e.g., '/extract-lecture')
 * @param {Object} body - Request payload
 * @param {AbortSignal} [signal] - Optional abort signal for cancellation
 * @returns {Promise<Object>} Parsed JSON response
 */
async function apiPost(endpoint, body, signal) {
  const url = `${API_BASE}${endpoint}`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request was cancelled.');
    }
    throw err;
  }
}

/**
 * Extract lecture content and generate a summary.
 * @param {string} text - Extracted lecture text
 * @returns {Promise<{hash: string, summary: Object}>}
 */
export async function extractLecture(text) {
  return apiPost('/extract-lecture', { text });
}

/**
 * Generate quiz questions from lecture content.
 * @param {string} text - Extracted lecture text
 * @param {number} [count=10] - Number of questions to generate
 * @returns {Promise<{hash: string, questions: Array}>}
 */
export async function generateQuiz(text, count = 10) {
  return apiPost('/generate-quiz', { text, count });
}

/**
 * Send a chat message with lecture context.
 * @param {string} text - Extracted lecture text (context)
 * @param {string} question - User's question
 * @param {Array} [history=[]] - Previous chat messages
 * @returns {Promise<{answer: string}>}
 */
export async function chatWithLecture(text, question, history = []) {
  return apiPost('/chat', { text, question, history });
}

/**
 * Health check for the backend.
 * @returns {Promise<boolean>}
 */
export async function healthCheck() {
  try {
    const response = await fetch(`${API_BASE.replace('/api', '')}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
