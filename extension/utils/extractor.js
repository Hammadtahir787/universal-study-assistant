/**
 * Text Extraction Orchestrator
 * Coordinates between content script extraction and PDF processing.
 * Determines the best extraction strategy based on page content.
 */

/**
 * Known LMS content selectors for popular platforms.
 * Ordered by specificity — the first match wins.
 */
const LMS_SELECTORS = [
  // Canvas LMS
  { platform: 'Canvas', selectors: ['#content', '.show-content', '#wiki_page_show'] },
  // Moodle
  { platform: 'Moodle', selectors: ['#region-main', '.course-content', '[role="main"]'] },
  // Blackboard
  { platform: 'Blackboard', selectors: ['#containerdiv', '#content_listContainer', '.locationPane'] },
  // D2L Brightspace
  { platform: 'Brightspace', selectors: ['.d2l-page-main', '.d2l-body', '#ContentView'] },
  // Google Classroom
  { platform: 'Classroom', selectors: ['.xyDKxd', '.EZrbud', '[data-stream-item-id]'] },
  // Generic fallback
  { platform: 'Generic', selectors: ['main', 'article', '[role="main"]', '.content', '#content'] },
];

/**
 * File extensions we look for when scanning downloadable files.
 */
const DOWNLOADABLE_EXTENSIONS = ['.pdf', '.pptx', '.ppt', '.docx', '.doc', '.xlsx', '.xls', '.txt', '.zip'];

/**
 * Detect which LMS platform the current page belongs to.
 * @returns {{ platform: string, selector: string } | null}
 */
export function detectLMSPlatform() {
  for (const lms of LMS_SELECTORS) {
    for (const selector of lms.selectors) {
      const el = document.querySelector(selector);
      if (el && el.innerText.trim().length > 50) {
        return { platform: lms.platform, selector };
      }
    }
  }
  return null;
}

/**
 * Extract visible text content from the current page.
 * Tries LMS-specific selectors first, then falls back to body text.
 * @returns {{ text: string, platform: string, charCount: number }}
 */
export function extractPageText() {
  const detected = detectLMSPlatform();

  let text = '';
  let platform = 'Unknown';

  if (detected) {
    const el = document.querySelector(detected.selector);
    text = el ? cleanText(el.innerText) : '';
    platform = detected.platform;
  }

  // Fallback: grab body text if LMS detection fails or text is too short
  if (text.length < 100) {
    text = cleanText(document.body.innerText);
    platform = platform === 'Unknown' ? 'Generic' : platform;
  }

  return {
    text,
    platform,
    charCount: text.length,
  };
}

/**
 * Detect embedded PDF viewers on the page.
 * Looks for <embed>, <iframe>, <object> with PDF sources, and
 * LMS-specific PDF viewer containers.
 * @returns {Array<{ type: string, url: string }>}
 */
export function detectEmbeddedPDFs() {
  const pdfs = [];

  // Check <embed> elements
  document.querySelectorAll('embed[type="application/pdf"], embed[src*=".pdf"]').forEach(el => {
    const url = el.src || el.getAttribute('data-url');
    if (url) pdfs.push({ type: 'embed', url: resolveURL(url) });
  });

  // Check <iframe> elements  
  document.querySelectorAll('iframe').forEach(el => {
    const src = el.src || '';
    if (src.includes('.pdf') || src.includes('/preview') || src.includes('viewer')) {
      pdfs.push({ type: 'iframe', url: resolveURL(src) });
    }
  });

  // Check <object> elements
  document.querySelectorAll('object[type="application/pdf"], object[data*=".pdf"]').forEach(el => {
    const url = el.data || el.getAttribute('data');
    if (url) pdfs.push({ type: 'object', url: resolveURL(url) });
  });

  // Canvas DocViewer
  document.querySelectorAll('[data-api-endpoint*="files"], .ef-file-preview-header a').forEach(el => {
    const url = el.getAttribute('data-api-endpoint') || el.href;
    if (url && url.includes('files')) {
      pdfs.push({ type: 'canvas-docviewer', url: resolveURL(url) });
    }
  });

  return pdfs;
}

/**
 * Scan the page for all downloadable file links.
 * @returns {Array<{ filename: string, url: string, extension: string }>}
 */
export function scanDownloadableFiles() {
  const files = [];
  const seen = new Set();

  document.querySelectorAll('a[href]').forEach(anchor => {
    const href = anchor.href || '';
    const lowerHref = href.toLowerCase();

    for (const ext of DOWNLOADABLE_EXTENSIONS) {
      if (lowerHref.includes(ext) || lowerHref.includes('download') || lowerHref.includes('/files/')) {
        const url = resolveURL(href);
        if (!seen.has(url)) {
          seen.add(url);
          const filename = extractFilename(href) || anchor.textContent.trim() || `file${ext}`;
          files.push({
            filename,
            url,
            extension: ext,
          });
        }
        break;
      }
    }
  });

  return files;
}

/**
 * Fetch a PDF document as an ArrayBuffer.
 * Used for sending to the offscreen document for pdf.js processing.
 * @param {string} url - URL of the PDF
 * @returns {Promise<ArrayBuffer>}
 */
export async function fetchPDFBlob(url) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Failed to fetch PDF: ${response.status} ${response.statusText}`);
  }
  return await response.arrayBuffer();
}

// ─── Helpers ───

function cleanText(text) {
  return text
    .replace(/\s+/g, ' ')         // Collapse whitespace
    .replace(/\n{3,}/g, '\n\n')   // Limit consecutive newlines
    .trim();
}

function resolveURL(url) {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

function extractFilename(url) {
  try {
    const pathname = new URL(url).pathname;
    const parts = pathname.split('/');
    return decodeURIComponent(parts[parts.length - 1]) || null;
  } catch {
    return null;
  }
}
