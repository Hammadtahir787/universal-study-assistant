/**
 * Side Panel Main Controller — sidepanel.js
 * 
 * Orchestrates tab switching, extraction triggers, and delegates
 * to individual component modules for each tab.
 */

import { initChat } from './components/chat.js';
import { initSummary } from './components/summary.js';
import { initQuiz } from './components/quiz.js';
import { initCGPA } from './components/cgpa.js';
import { initDownloads } from './components/downloads.js';

// ─── State ───

const state = {
  extractedText: '',
  pageInfo: null,
  activeTab: 'chat',
  backendOnline: false,
};

// ─── DOM References ───

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const SVG_SUN = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`;
const SVG_MOON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

const elements = {
  statusText: $('#statusText'),
  btnExtract: $('#btnExtract'),
  btnSettings: $('#btnSettings'),
  extractBanner: $('#extractBanner'),
  extractBannerText: $('#extractBannerText'),
  extractBannerAction: $('#extractBannerAction'),
  tabNav: $('#tabNav'),
  loadingOverlay: $('#loadingOverlay'),
  loadingText: $('#loadingText'),
  toastContainer: $('#toastContainer'),
};

// ─── Tab Switching ───

function initTabs() {
  $$('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      switchTab(tabId);
    });
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;

  // Update tab buttons
  $$('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  // Update tab panels
  $$('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab${capitalize(tabId)}`);
  });
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// ─── Text Extraction ───

async function extractContent() {
  showLoading('Extracting page content...');

  try {
    const result = await sendMessage({ action: 'REQUEST_EXTRACTION' });

    if (result?.success && result?.data?.text) {
      state.extractedText = result.data.text;
      state.pageInfo = result.data;

      updateBanner(true, `✅ Extracted ${result.data.charCount.toLocaleString()} chars from ${result.data.platform}`);
      showToast('Content extracted successfully!', 'success');
      elements.statusText.textContent = `${result.data.platform} • ${result.data.charCount.toLocaleString()} chars`;
    } else {
      const errorMsg = result?.error || 'No extractable content found on this page. Try opening a lecture.';
      updateBanner(false, errorMsg);
      showToast(result?.error ? 'Extraction failed' : 'No extractable content found.', result?.error ? 'error' : 'warning');
    }
  } catch (err) {
    updateBanner(false, `Extraction error: ${err.message}`);
    showToast(`Extraction error: ${err.message}`, 'error');
  } finally {
    hideLoading();
  }
}

function updateBanner(success, text) {
  elements.extractBanner.classList.toggle('success', success);
  elements.extractBannerText.textContent = text;
}

// ─── Loading Overlay ───

function showLoading(text = 'Processing...') {
  elements.loadingText.textContent = text;
  elements.loadingOverlay.classList.remove('hidden');
}

function hideLoading() {
  elements.loadingOverlay.classList.add('hidden');
}

// ─── Toast Notifications ───

function showToast(message, type = 'info') {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  elements.toastContainer.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 3500);
}

// ─── Chrome Messaging Helper ───

function sendMessage(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

// ─── Backend Health Check ───

async function checkBackendHealth() {
  try {
    const result = await sendMessage({ action: 'HEALTH_CHECK' });
    state.backendOnline = result?.success || false;
    elements.statusText.textContent = state.backendOnline
      ? 'Backend connected'
      : 'Backend offline — start the server';
  } catch {
    state.backendOnline = false;
    elements.statusText.textContent = 'Backend offline';
  }
}

// ─── Restore State ───

async function restoreState() {
  try {
    const result = await sendMessage({ action: 'GET_STORED_TEXT' });
    if (result?.success && result.data) {
      state.extractedText = result.data;
      updateBanner(true, `✅ Previous extraction loaded (${result.data.length.toLocaleString()} chars)`);
    }

    const pageResult = await sendMessage({ action: 'GET_PAGE_INFO' });
    if (pageResult?.success && pageResult.data) {
      state.pageInfo = pageResult.data;
      elements.statusText.textContent = `${pageResult.data.platform} detected`;
    }
  } catch {
    // No stored state, that's fine
  }
}

// ─── Theme Management ───

async function initTheme() {
  const data = await chrome.storage.local.get('settings');
  const theme = data?.settings?.theme || 'dark';
  applyTheme(theme);
  
  elements.btnSettings.addEventListener('click', async () => {
    const currentTheme = document.documentElement.classList.contains('light-theme') ? 'light' : 'dark';
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    applyTheme(newTheme);
    
    const stored = await chrome.storage.local.get('settings');
    const settingsObj = stored.settings || {};
    settingsObj.theme = newTheme;
    await chrome.storage.local.set({ settings: settingsObj });
  });
}

function applyTheme(theme) {
  if (theme === 'light') {
    document.documentElement.classList.add('light-theme');
    elements.btnSettings.innerHTML = SVG_MOON;
    elements.btnSettings.title = 'Switch to Dark Mode';
  } else {
    document.documentElement.classList.remove('light-theme');
    elements.btnSettings.innerHTML = SVG_SUN;
    elements.btnSettings.title = 'Switch to Light Mode';
  }
}

// ─── Initialize ───

async function init() {
  // Set up theme
  await initTheme();

  // Set up tabs
  initTabs();

  // Set up extraction buttons
  elements.btnExtract.addEventListener('click', extractContent);
  elements.extractBannerAction.addEventListener('click', extractContent);

  // Restore previous state
  await restoreState();

  // Check backend health
  await checkBackendHealth();

  // Initialize all tab components with shared state and helpers
  const context = {
    getState: () => state,
    sendMessage,
    showLoading,
    hideLoading,
    showToast,
  };

  initChat(context);
  initSummary(context);
  initQuiz(context);
  initCGPA(context);
  initDownloads(context);
}

// Start
document.addEventListener('DOMContentLoaded', init);
