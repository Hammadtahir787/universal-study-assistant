/**
 * Downloads Tab Component — components/downloads.js
 * 
 * Scans the current LMS page for downloadable lecture files
 * and provides one-click bulk download functionality.
 */

let ctx;

const $ = (sel) => document.querySelector(sel);

// File type icons
const FILE_ICONS = {
  '.pdf': '📄',
  '.pptx': '📊',
  '.ppt': '📊',
  '.docx': '📝',
  '.doc': '📝',
  '.xlsx': '📈',
  '.xls': '📈',
  '.txt': '📃',
  '.zip': '📦',
};

export function initDownloads(context) {
  ctx = context;

  const btnScan = $('#btnScanFiles');
  const btnDownloadAll = $('#btnDownloadAll');
  const downloadsList = $('#downloadsList');

  let files = [];

  btnScan.addEventListener('click', scanForFiles);
  btnDownloadAll.addEventListener('click', downloadAllFiles);

  async function scanForFiles() {
    btnScan.disabled = true;

    downloadsList.innerHTML = `
      <div class="skeleton skeleton-card"></div>
      <div class="skeleton skeleton-card"></div>
      <div class="skeleton skeleton-card"></div>
    `;

    try {
      const result = await ctx.sendMessage({ action: 'SCAN_DOWNLOADS' });

      if (result?.success && result.data?.length) {
        files = result.data;
        renderFiles();
        btnDownloadAll.classList.remove('hidden');
        ctx.showToast(`Found ${files.length} downloadable files!`, 'success');
      } else {
        files = [];
        downloadsList.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">🔍</div>
            <h3>No Files Found</h3>
            <p>No downloadable lecture files detected on this page. Try navigating to a course content page.</p>
          </div>
        `;
        btnDownloadAll.classList.add('hidden');
        ctx.showToast('No downloadable files found.', 'warning');
      }
    } catch (err) {
      downloadsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">❌</div>
          <h3>Scan Failed</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>
      `;
      ctx.showToast(`Scan failed: ${err.message}`, 'error');
    } finally {
      btnScan.disabled = false;
    }
  }

  function renderFiles() {
    downloadsList.innerHTML = files.map((file, idx) => `
      <div class="download-item" data-file-idx="${idx}">
        <div class="download-icon">${FILE_ICONS[file.extension] || '📁'}</div>
        <div class="download-info">
          <div class="download-name" title="${escapeHtml(file.filename)}">${escapeHtml(file.filename)}</div>
          <div class="download-ext">${file.extension.toUpperCase().replace('.', '')}</div>
        </div>
        <button class="download-btn" data-download-idx="${idx}">Download</button>
      </div>
    `).join('');

    // Bind individual download buttons
    downloadsList.querySelectorAll('.download-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.downloadIdx);
        const file = files[idx];
        btn.textContent = '...';
        btn.disabled = true;

        try {
          await ctx.sendMessage({
            action: 'DOWNLOAD_FILES',
            files: [file],
          });
          btn.textContent = '✓ Done';
          btn.style.color = 'var(--success)';
          btn.style.borderColor = 'var(--success)';
        } catch (err) {
          btn.textContent = 'Failed';
          btn.style.color = 'var(--error)';
          ctx.showToast(`Download failed: ${err.message}`, 'error');
        }
      });
    });
  }

  async function downloadAllFiles() {
    if (!files.length) return;

    btnDownloadAll.disabled = true;
    btnDownloadAll.textContent = 'Downloading...';
    ctx.showLoading(`Downloading ${files.length} files...`);

    try {
      const result = await ctx.sendMessage({
        action: 'DOWNLOAD_FILES',
        files,
      });

      if (result?.success) {
        const succeeded = result.data.filter(r => r.success).length;
        const failed = result.data.filter(r => !r.success).length;

        ctx.showToast(
          `Downloaded ${succeeded} files${failed > 0 ? `, ${failed} failed` : ''}`,
          failed > 0 ? 'warning' : 'success'
        );
      }
    } catch (err) {
      ctx.showToast(`Bulk download failed: ${err.message}`, 'error');
    } finally {
      btnDownloadAll.disabled = false;
      btnDownloadAll.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        Download All
      `;
      ctx.hideLoading();
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
