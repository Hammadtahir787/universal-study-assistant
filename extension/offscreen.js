/**
 * Offscreen Document Script — offscreen.js
 * 
 * Runs pdf.js in a controlled DOM environment to extract text from PDF files.
 * Uses port-based messaging to communicate with the service worker,
 * avoiding the chrome.runtime.sendMessage loop issue.
 */

// ─── pdf.js Setup ───

let pdfjsLib = null;

async function initPDFJS() {
  if (pdfjsLib) return;

  try {
    pdfjsLib = await import(chrome.runtime.getURL('lib/pdf.min.mjs'));
    pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.mjs');
    console.log('[Offscreen] pdf.js loaded successfully');
  } catch (err) {
    console.error('[Offscreen] Failed to load pdf.js:', err);
    throw new Error('pdf.js library not found. Please add pdf.min.mjs and pdf.worker.min.mjs to the lib/ folder.');
  }
}

// ─── PDF Text Extraction ───

async function extractTextFromPDF(pdfData) {
  await initPDFJS();

  const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
  const totalPages = pdf.numPages;
  const pageTexts = [];

  console.log(`[Offscreen] Parsing PDF: ${totalPages} pages`);

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Reconstruct text preserving some structure
    let lastY = null;
    let pageText = '';

    for (const item of textContent.items) {
      if (item.str === undefined) continue;

      const currentY = item.transform ? item.transform[5] : null;
      if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 2) {
        pageText += '\n';
      } else if (pageText.length > 0 && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
        pageText += ' ';
      }

      pageText += item.str;
      lastY = currentY;
    }

    if (pageText.trim()) {
      pageTexts.push(`--- Page ${pageNum} ---\n${pageText.trim()}`);
    }
  }

  const fullText = pageTexts.join('\n\n');
  console.log(`[Offscreen] Extracted ${fullText.length} characters from ${totalPages} pages`);
  return fullText;
}

function base64ToArrayBuffer(base64) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// ─── Port-based Message Listener ───
// Uses chrome.runtime.onConnect instead of onMessage to avoid
// the service worker intercepting its own messages.

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'pdf-parse') return;

  console.log('[Offscreen] Connection received on pdf-parse port');

  port.onMessage.addListener(async (message) => {
    if (message.action !== 'PARSE_PDF') {
      port.postMessage({ success: false, error: 'Unknown action' });
      return;
    }

    try {
      console.log('[Offscreen] Starting PDF parse...');
      const pdfData = base64ToArrayBuffer(message.data);
      const text = await extractTextFromPDF(pdfData);
      port.postMessage({ success: true, data: text });
    } catch (err) {
      console.error('[Offscreen] PDF parsing error:', err);
      port.postMessage({ success: false, error: err.message });
    }
  });
});

console.log('[Offscreen] Offscreen document ready, waiting for connections.');
