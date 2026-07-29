/**
 * Service Worker — background.js
 * 
 * Central message hub for the extension:
 * - Routes messages between content script, side panel, and offscreen document
 * - Handles API calls to the backend (avoids CORS issues)
 * - Manages offscreen document lifecycle for PDF processing
 * - Stores state in chrome.storage for persistence
 */

// ─── Constants ───

const API_BASE = 'http://localhost:8000';
let offscreenReady = false;

// ─── Side Panel Setup ───

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// ─── Extension Install Handler ───

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set({
      settings: {
        apiBase: API_BASE,
        theme: 'dark',
        quizCount: 10,
      },
      extractedText: '',
      pageInfo: null,
    });
    console.log('[LMS Assistant] Extension installed successfully.');
  }
});

// ─── Offscreen Document Management ───

async function ensureOffscreenDocument() {
  if (offscreenReady) return;

  try {
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL('offscreen.html')],
    });

    if (existingContexts.length > 0) {
      offscreenReady = true;
      return;
    }

    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_PARSER'],
      justification: 'Parse PDF documents using pdf.js for text extraction',
    });

    offscreenReady = true;
    console.log('[LMS Assistant] Offscreen document created.');
  } catch (err) {
    console.error('[LMS Assistant] Failed to create offscreen document:', err);
    throw err;
  }
}

// ─── API Helper ───

async function apiCall(endpoint, body) {
  const settings = await chrome.storage.local.get('settings');
  const base = settings?.settings?.apiBase || API_BASE;

  const response = await fetch(`${base}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || `API Error: ${response.status}`);
  }

  return await response.json();
}

// ─── PDF Fetch & Parse Helper ───

async function fetchAndParsePDF(pdfUrl) {
  console.log('[LMS Assistant] Fetching PDF:', pdfUrl);

  let base64Data = null;
  let authBlocked = false;

  // Try via content script first (preserves auth cookies for LMS)
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      const fetchResult = await chrome.tabs.sendMessage(tab.id, {
        action: 'FETCH_PDF',
        url: pdfUrl,
      });
      if (fetchResult?.success && fetchResult.data) {
        base64Data = fetchResult.data;
        console.log('[LMS Assistant] PDF fetched via content script');
      }
    }
  } catch (err) {
    console.warn('[LMS Assistant] Content script fetch failed:', err.message);
  }

  // Fallback 1: fetch directly from service worker
  if (!base64Data) {
    try {
      const res = await fetch(pdfUrl, { credentials: 'include' });
      
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
         authBlocked = true;
         throw new Error(`LMS Authentication blocked the download.`);
      }

      const buffer = await res.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      base64Data = btoa(binary);
      console.log('[LMS Assistant] PDF fetched directly from service worker');
    } catch (err) {
      console.warn(`[LMS Assistant] Service worker fetch failed: ${err.message}`);
    }
  }

  // Fallback 2: Bypassing SameSite cookie restrictions via temporary authenticated tab
  if (!base64Data && authBlocked) {
    console.log('[LMS Assistant] Attempting to bypass LMS auth via temporary background tab...');
    try {
      const urlObj = new URL(pdfUrl);
      
      // Open a background tab to the LMS origin
      const tempTab = await chrome.tabs.create({ url: urlObj.origin, active: false });
      
      // Wait for tab to load
      await new Promise(resolve => {
          chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
              if (tabId === tempTab.id && info.status === 'complete') {
                  chrome.tabs.onUpdated.removeListener(listener);
                  resolve();
              }
          });
      });

      // Inject fetch script directly into the authenticated tab context
      const injection = await chrome.scripting.executeScript({
          target: { tabId: tempTab.id },
          func: async (targetUrl) => {
              const res = await fetch(targetUrl, { credentials: 'include' });
              if (!res.ok) throw new Error('HTTP ' + res.status);
              const buffer = await res.arrayBuffer();
              const bytes = new Uint8Array(buffer);
              let binary = '';
              for (let i = 0; i < bytes.length; i += 8192) {
                  binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
              }
              return btoa(binary);
          },
          args: [pdfUrl]
      });

      await chrome.tabs.remove(tempTab.id);

      if (injection && injection[0]?.result) {
          base64Data = injection[0].result;
          console.log('[LMS Assistant] PDF fetched successfully via temporary tab!');
      } else {
          throw new Error('Temporary tab returned empty data');
      }
    } catch (err) {
      throw new Error(`LMS Authentication bypass failed: ${err.message}`);
    }
  }

  if (!base64Data) {
     throw new Error('Failed to fetch PDF data from LMS.');
  }

  // Step 2: Create offscreen document and parse
  await ensureOffscreenDocument();

  const text = await new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({ name: 'pdf-parse' });
    
    port.onMessage.addListener((msg) => {
      port.disconnect();
      if (msg.success) {
        resolve(msg.data);
      } else {
        reject(new Error(msg.error || 'PDF parsing failed in offscreen document'));
      }
    });

    port.onDisconnect.addListener(() => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      }
    });

    port.postMessage({ action: 'PARSE_PDF', data: base64Data });
  });

  console.log(`[LMS Assistant] PDF parsed: ${text.length} characters extracted`);
  return text;
}

// ─── Message Router ───

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Ignore messages from offscreen document (they use ports now)
  if (message.target === 'offscreen') return false;

  handleMessage(message, sender)
    .then(result => sendResponse(result))
    .catch(err => {
      console.error('[LMS Assistant] Message handler error:', err);
      sendResponse({ success: false, error: err.message });
    });

  return true; // Keep channel open for async responses
});

async function handleMessage(message, sender) {
  switch (message.action) {
    // ─── Page Events ───

    case 'PAGE_LOADED': {
      await chrome.storage.local.set({ pageInfo: message.data });
      return { success: true };
    }

    // ─── Text Extraction ───

    case 'REQUEST_EXTRACTION': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active tab found');
      if (!tab?.url) throw new Error('No active tab URL found');

      const tabUrl = tab.url.toLowerCase();
      const isPdfUrl = tabUrl.endsWith('.pdf') || 
                       tabUrl.includes('.pdf?') || 
                       tabUrl.includes('.pdf#') ||
                       tabUrl.includes('/pluginfile.php') && tabUrl.includes('.pdf');

      // ── Case 1: Direct PDF URL (native Chrome PDF viewer) ──
      if (isPdfUrl) {
        console.log('[LMS Assistant] Native PDF detected, extracting via pdf.js...');
        try {
          const text = await fetchAndParsePDF(tab.url);
          if (text && text.trim().length > 10) {
            const data = {
              text,
              platform: 'PDF Document',
              charCount: text.length,
            };
            await chrome.storage.local.set({ extractedText: text, pageInfo: data });
            return { success: true, data };
          }
        } catch (err) {
          console.error('[LMS Assistant] PDF extraction failed:', err);
          return { success: false, error: `PDF extraction failed: ${err.message}` };
        }
      }

      // ── Case 2: Normal HTML page (LMS content) ──
      let result = null;
      try {
        result = await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_TEXT' });
      } catch (err) {
        console.warn('[LMS Assistant] Content script not reachable:', err.message);
      }

      // If HTML extraction succeeded with enough text, return it
      if (result?.success && result.data?.text && result.data.text.trim().length >= 100) {
        await chrome.storage.local.set({
          extractedText: result.data.text,
          pageInfo: result.data,
        });
        return result;
      }

      // ── Case 3: HTML page but with embedded PDFs ──
      try {
        const pdfCheck = await chrome.tabs.sendMessage(tab.id, { action: 'DETECT_PDFS' });
        if (pdfCheck?.success && pdfCheck.data?.length > 0) {
          console.log(`[LMS Assistant] Found ${pdfCheck.data.length} embedded PDFs, extracting first...`);
          const text = await fetchAndParsePDF(pdfCheck.data[0].url);
          if (text && text.trim().length > 10) {
            const data = {
              text,
              platform: result?.data?.platform || 'PDF Document',
              charCount: text.length,
            };
            await chrome.storage.local.set({ extractedText: text, pageInfo: data });
            return { success: true, data };
          }
        }
      } catch (err) {
        console.warn('[LMS Assistant] Embedded PDF detection failed:', err.message);
      }

      // ── Case 4: Return whatever HTML we got, even if short ──
      if (result?.success && result.data?.text) {
        await chrome.storage.local.set({
          extractedText: result.data.text,
          pageInfo: result.data,
        });
        return result;
      }

      return { success: false, error: 'No extractable content found on this page.' };
    }

    // ─── PDF Processing (standalone) ───

    case 'REQUEST_PDF_EXTRACTION': {
      const text = await fetchAndParsePDF(message.url);
      await chrome.storage.local.set({ extractedText: text });
      return { success: true, data: text };
    }

    // ─── PDF Detection ───

    case 'DETECT_PDFS': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active tab found');
      return await chrome.tabs.sendMessage(tab.id, { action: 'DETECT_PDFS' });
    }

    // ─── Download Scanning ───

    case 'SCAN_DOWNLOADS': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active tab found');
      return await chrome.tabs.sendMessage(tab.id, { action: 'SCAN_DOWNLOADS' });
    }

    // ─── Bulk Download ───

    case 'DOWNLOAD_FILES': {
      const results = [];
      for (const file of message.files) {
        try {
          const downloadId = await chrome.downloads.download({
            url: file.url,
            filename: file.filename,
            conflictAction: 'uniquify',
          });
          results.push({ url: file.url, downloadId, success: true });
        } catch (err) {
          results.push({ url: file.url, success: false, error: err.message });
        }
      }
      return { success: true, data: results };
    }

    // ─── Backend API Calls ───

    case 'API_EXTRACT_LECTURE': {
      const data = await apiCall('/api/extract-lecture', { text: message.text });
      return { success: true, data };
    }

    case 'API_GENERATE_QUIZ': {
      const data = await apiCall('/api/generate-quiz', {
        text: message.text,
        count: message.count || 10,
      });
      return { success: true, data };
    }

    case 'API_CHAT': {
      const data = await apiCall('/api/chat', {
        text: message.text,
        question: message.question,
        history: message.history || [],
      });
      return { success: true, data };
    }

    // ─── Health Check ───

    case 'HEALTH_CHECK': {
      try {
        const settings = await chrome.storage.local.get('settings');
        const base = settings?.settings?.apiBase || API_BASE;
        const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) });
        return { success: response.ok, data: response.ok ? 'Backend is online' : 'Backend is offline' };
      } catch {
        return { success: false, data: 'Backend is unreachable' };
      }
    }

    // ─── Storage ───

    case 'GET_STORED_TEXT': {
      const stored = await chrome.storage.local.get('extractedText');
      return { success: true, data: stored.extractedText || '' };
    }

    case 'GET_PAGE_INFO': {
      const stored = await chrome.storage.local.get('pageInfo');
      return { success: true, data: stored.pageInfo || null };
    }

    default:
      return { success: false, error: `Unknown action: ${message.action}` };
  }
}
