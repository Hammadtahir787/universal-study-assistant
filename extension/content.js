/**
 * Content Script — content.js
 * 
 * Injected into every page to:
 * 1. Extract visible text content from LMS pages
 * 2. Detect embedded PDF viewers
 * 3. Scan for downloadable file links
 * 4. Communicate with the service worker via chrome.runtime messaging
 * 
 * Runs in the page's origin context (has access to cookies for authenticated fetches)
 * but is isolated from the page's JavaScript.
 */

(function () {
  'use strict';

  // ─── LMS Platform Detection ───

  const LMS_SELECTORS = [
    { platform: 'Canvas', selectors: ['#content', '.show-content', '#wiki_page_show', '.ic-Layout-contentMain'] },
    { platform: 'Moodle', selectors: ['#region-main', '.course-content', '[role="main"]', '#page-content'] },
    { platform: 'Blackboard', selectors: ['#containerdiv', '#content_listContainer', '.locationPane', '#contentPanel'] },
    { platform: 'Brightspace', selectors: ['.d2l-page-main', '.d2l-body', '#ContentView', '.d2l-page-content'] },
    { platform: 'Classroom', selectors: ['.xyDKxd', '.EZrbud', '.CL2BNe'] },
    { platform: 'Generic', selectors: ['main', 'article', '[role="main"]', '.content', '#content'] },
  ];

  const DOWNLOADABLE_EXTENSIONS = ['.pdf', '.pptx', '.ppt', '.docx', '.doc', '.xlsx', '.xls', '.txt', '.zip'];

  // ─── Core Extraction Functions ───

  function detectPlatform() {
    for (const lms of LMS_SELECTORS) {
      for (const selector of lms.selectors) {
        try {
          const el = document.querySelector(selector);
          if (el && el.innerText && el.innerText.trim().length > 50) {
            return { platform: lms.platform, selector };
          }
        } catch (e) {
          // Invalid selector, skip
        }
      }
    }
    return null;
  }

  function extractVisibleText() {
    const detected = detectPlatform();
    let text = '';
    let platform = 'Unknown';

    if (detected) {
      const el = document.querySelector(detected.selector);
      text = el ? el.innerText : '';
      platform = detected.platform;
    }

    if (text.trim().length < 100) {
      text = document.body.innerText || '';
      if (platform === 'Unknown') platform = 'Generic';
    }

    // Clean up the text
    text = text
      .replace(/\t/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { text, platform, charCount: text.length };
  }

  function detectEmbeddedPDFs() {
    const pdfs = [];

    // <embed> with PDF
    document.querySelectorAll('embed[type="application/pdf"], embed[src*=".pdf"]').forEach(el => {
      const url = el.src || el.getAttribute('data-url');
      if (url) pdfs.push({ type: 'embed', url: makeAbsolute(url) });
    });

    // <iframe> with PDF
    document.querySelectorAll('iframe').forEach(el => {
      const src = el.src || '';
      if (src.toLowerCase().includes('.pdf') || src.includes('/preview') || src.includes('viewer.action')) {
        pdfs.push({ type: 'iframe', url: makeAbsolute(src) });
      }
    });

    // <object> with PDF
    document.querySelectorAll('object[type="application/pdf"], object[data*=".pdf"]').forEach(el => {
      const url = el.data;
      if (url) pdfs.push({ type: 'object', url: makeAbsolute(url) });
    });

    // Direct links to PDFs visible on the page
    document.querySelectorAll('a[href*=".pdf"]').forEach(el => {
      if (el.href) pdfs.push({ type: 'link', url: makeAbsolute(el.href) });
    });

    // Deduplicate
    const seen = new Set();
    return pdfs.filter(p => {
      if (seen.has(p.url)) return false;
      seen.add(p.url);
      return true;
    });
  }

  function scanDownloadableFiles() {
    const files = [];
    const seen = new Set();

    document.querySelectorAll('a[href]').forEach(anchor => {
      const href = anchor.href || '';
      const lowerHref = href.toLowerCase();

      for (const ext of DOWNLOADABLE_EXTENSIONS) {
        if (lowerHref.endsWith(ext) || lowerHref.includes(ext + '?') || lowerHref.includes(ext + '#')) {
          const url = makeAbsolute(href);
          if (!seen.has(url)) {
            seen.add(url);
            const filename = extractFilename(href) || anchor.textContent.trim().substring(0, 80) || `file${ext}`;
            files.push({ filename, url, extension: ext });
          }
          break;
        }
      }
    });

    return files;
  }

  // ─── Helpers ───

  function makeAbsolute(url) {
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
      const name = decodeURIComponent(parts[parts.length - 1]);
      return name || null;
    } catch {
      return null;
    }
  }

  // ─── Message Listener ───

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action) {
      case 'EXTRACT_TEXT': {
        const result = extractVisibleText();
        sendResponse({ success: true, data: result });
        break;
      }

      case 'DETECT_PDFS': {
        const pdfs = detectEmbeddedPDFs();
        sendResponse({ success: true, data: pdfs });
        break;
      }

      case 'SCAN_DOWNLOADS': {
        const files = scanDownloadableFiles();
        sendResponse({ success: true, data: files });
        break;
      }

      case 'FETCH_PDF': {
        // Fetch PDF blob from the page's origin (uses page cookies for auth)
        fetch(message.url, { credentials: 'include' })
          .then(response => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.arrayBuffer();
          })
          .then(buffer => {
            // Convert ArrayBuffer to base64 for messaging
            const bytes = new Uint8Array(buffer);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            const base64 = btoa(binary);
            sendResponse({ success: true, data: base64 });
          })
          .catch(err => {
            sendResponse({ success: false, error: err.message });
          });
        return true; // Keep message channel open for async response
      }

      case 'PING': {
        sendResponse({ success: true, data: 'pong' });
        break;
      }

      default:
        sendResponse({ success: false, error: `Unknown action: ${message.action}` });
    }

    // Return true for synchronous responses that already called sendResponse
    return false;
  });

  // ─── Auto-Detection on Load ───

  // Notify the service worker that a page loaded with potential content
  const pageInfo = {
    url: window.location.href,
    title: document.title,
    platform: detectPlatform()?.platform || 'Unknown',
    hasPDFs: detectEmbeddedPDFs().length > 0,
    hasDownloads: scanDownloadableFiles().length > 0,
  };

  chrome.runtime.sendMessage({
    action: 'PAGE_LOADED',
    data: pageInfo,
  }).catch(() => {
    // Service worker might not be ready yet, that's okay
  });

})();
