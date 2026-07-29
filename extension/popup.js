/**
 * Popup Script — popup.js
 * 
 * Minimal popup UI that serves as a quick-launch point for
 * the full side panel experience.
 */

document.addEventListener('DOMContentLoaded', async () => {
  const btnOpenSidePanel = document.getElementById('btnOpenSidePanel');
  const btnQuickExtract = document.getElementById('btnQuickExtract');
  const statusDot = document.getElementById('statusDot');
  const backendStatus = document.getElementById('backendStatus');
  const popupStatus = document.getElementById('popupStatus');

  // Open side panel
  btnOpenSidePanel.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      }
    } catch (err) {
      popupStatus.textContent = `Error: ${err.message}`;
    }
  });

  // Quick extract
  btnQuickExtract.addEventListener('click', async () => {
    btnQuickExtract.textContent = 'Extracting...';
    btnQuickExtract.disabled = true;

    try {
      const result = await chrome.runtime.sendMessage({ action: 'REQUEST_EXTRACTION' });
      if (result?.success && result?.data?.text) {
        btnQuickExtract.textContent = `✓ Extracted ${result.data.charCount.toLocaleString()} chars`;
        popupStatus.textContent = `${result.data.platform} content extracted`;
      } else {
        btnQuickExtract.textContent = 'No content found';
      }
    } catch (err) {
      btnQuickExtract.textContent = `Failed: ${err.message}`;
    }

    setTimeout(() => {
      btnQuickExtract.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        Quick Extract Page
      `;
      btnQuickExtract.disabled = false;
    }, 3000);
  });

  // Backend health check
  try {
    const result = await chrome.runtime.sendMessage({ action: 'HEALTH_CHECK' });
    if (result?.success) {
      statusDot.classList.add('online');
      backendStatus.textContent = 'Backend connected';
    } else {
      statusDot.classList.add('offline');
      backendStatus.textContent = 'Backend offline — start the server';
    }
  } catch {
    statusDot.classList.add('offline');
    backendStatus.textContent = 'Cannot reach backend';
  }
});
