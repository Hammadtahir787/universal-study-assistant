/**
 * Summary Tab Component — components/summary.js
 * 
 * Generates and renders AI-powered lecture summaries with
 * key concepts, formulas, definitions, mnemonics, and exam tips.
 */

let ctx;

const $ = (sel) => document.querySelector(sel);

export function initSummary(context) {
  ctx = context;

  const btnGenerate = $('#btnGenerateSummary');
  const summaryContent = $('#summaryContent');

  btnGenerate.addEventListener('click', generateSummary);

  async function generateSummary() {
    const state = ctx.getState();

    if (!state.extractedText) {
      ctx.showToast('Please extract page content first.', 'warning');
      return;
    }

    // Show skeleton loaders
    summaryContent.innerHTML = `
      <div class="skeleton skeleton-card"></div>
      <div class="skeleton skeleton-card"></div>
      <div class="skeleton skeleton-line"></div>
      <div class="skeleton skeleton-line"></div>
      <div class="skeleton skeleton-line" style="width:60%"></div>
    `;

    btnGenerate.disabled = true;
    ctx.showLoading('Generating AI summary...');

    try {
      const result = await ctx.sendMessage({
        action: 'API_EXTRACT_LECTURE',
        text: state.extractedText,
      });

      if (result?.success && result.data?.summary) {
        renderSummary(result.data.summary);
        ctx.showToast('Summary generated!', 'success');
      } else {
        const errorMsg = result?.error || 'Could not generate summary. Try extracting content again.';
        summaryContent.innerHTML = createEmptyState('⚠️', 'Generation Failed', errorMsg);
        ctx.showToast('Summary generation failed.', 'error');
      }
    } catch (err) {
      summaryContent.innerHTML = createEmptyState('❌', 'Error', err.message);
      ctx.showToast(`Error: ${err.message}`, 'error');
    } finally {
      btnGenerate.disabled = false;
      ctx.hideLoading();
    }
  }

  function renderSummary(summary) {
    let html = '';

    // Title
    if (summary.title) {
      html += `
        <div class="summary-section">
          <h2 style="font-size: 18px; font-weight: 800; color: var(--text-primary); margin-bottom: 4px;">
            ${escapeHtml(summary.title)}
          </h2>
        </div>
      `;
    }

    // Key Concepts
    if (summary.key_concepts?.length) {
      html += `
        <div class="summary-section">
          <div class="summary-section-title">🎯 Key Concepts</div>
          ${summary.key_concepts.map(c => `
            <div class="summary-card">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <span class="summary-card-label">${escapeHtml(c.concept)}</span>
                ${c.importance ? `<span class="importance-badge ${c.importance}">${c.importance}</span>` : ''}
              </div>
              <div class="summary-card-content">${escapeHtml(c.explanation)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    // Formulas
    if (summary.formulas?.length) {
      html += `
        <div class="summary-section">
          <div class="summary-section-title">📐 Formulas</div>
          ${summary.formulas.map(f => `
            <div class="summary-card">
              <span class="summary-card-label">${escapeHtml(f.name)}</span>
              <div class="formula-block">${escapeHtml(f.formula)}</div>
              <div class="summary-card-content">${escapeHtml(f.when_to_use)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    // Definitions
    if (summary.definitions?.length) {
      html += `
        <div class="summary-section">
          <div class="summary-section-title">📖 Core Definitions</div>
          ${summary.definitions.map(d => `
            <div class="summary-card">
              <span class="summary-card-label">${escapeHtml(d.term)}</span>
              <div class="summary-card-content">${escapeHtml(d.definition)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    // Mnemonics
    if (summary.mnemonics?.length) {
      html += `
        <div class="summary-section">
          <div class="summary-section-title">🧠 Memory Mnemonics</div>
          ${summary.mnemonics.map(m => `
            <div class="summary-card">
              <span class="summary-card-label">${escapeHtml(m.for)}</span>
              <div style="font-size: 16px; font-weight: 700; color: var(--accent-primary-hover); margin: 8px 0;">
                ${escapeHtml(m.mnemonic)}
              </div>
              <div class="summary-card-content">${escapeHtml(m.breakdown)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    // Exam Tips
    if (summary.exam_tips?.length) {
      html += `
        <div class="summary-section">
          <div class="summary-section-title">💡 Exam Tips</div>
          ${summary.exam_tips.map(tip => `
            <div class="summary-card">
              <div class="summary-card-content">• ${escapeHtml(tip)}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    summaryContent.innerHTML = html || createEmptyState('📝', 'Empty Summary', 'The AI returned an empty summary.');
  }

  function createEmptyState(icon, title, description) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon">${icon}</div>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(description)}</p>
      </div>
    `;
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
