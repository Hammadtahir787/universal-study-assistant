/**
 * Quiz Tab Component — components/quiz.js
 * 
 * Generates and renders interactive MCQ quizzes and flashcards
 * from extracted lecture content. Features:
 * - MCQ mode with immediate answer feedback and explanations
 * - Flashcard mode with 3D flip animations
 * - Score tracking with progress bar
 */

let ctx;

const $ = (sel) => document.querySelector(sel);

export function initQuiz(context) {
  ctx = context;

  const btnGenerate = $('#btnGenerateQuiz');
  const quizContent = $('#quizContent');
  const quizCountSelect = $('#quizCount');
  const modeQuiz = $('#modeQuiz');
  const modeFlashcard = $('#modeFlashcard');
  const quizScoreBar = $('#quizScoreBar');
  const quizScoreValue = $('#quizScoreValue');
  const quizScoreFill = $('#quizScoreFill');

  let questions = [];
  let currentMode = 'quiz'; // 'quiz' or 'flashcard'
  let score = { correct: 0, total: 0 };

  // Mode toggle
  modeQuiz.addEventListener('click', () => {
    currentMode = 'quiz';
    modeQuiz.classList.add('active');
    modeFlashcard.classList.remove('active');
    if (questions.length) renderQuestions();
  });

  modeFlashcard.addEventListener('click', () => {
    currentMode = 'flashcard';
    modeFlashcard.classList.add('active');
    modeQuiz.classList.remove('active');
    if (questions.length) renderFlashcards();
  });

  // Generate button
  btnGenerate.addEventListener('click', generateQuiz);

  async function generateQuiz() {
    const state = ctx.getState();

    if (!state.extractedText) {
      ctx.showToast('Please extract page content first.', 'warning');
      return;
    }

    const count = parseInt(quizCountSelect.value);

    // Show skeleton
    quizContent.innerHTML = Array.from({ length: 3 }, () =>
      '<div class="skeleton skeleton-card"></div>'
    ).join('');

    btnGenerate.disabled = true;
    score = { correct: 0, total: 0 };
    updateScoreBar();
    ctx.showLoading(`Generating ${count} questions...`);

    try {
      const result = await ctx.sendMessage({
        action: 'API_GENERATE_QUIZ',
        text: state.extractedText,
        count,
      });

      if (result?.success && result.data?.questions?.length) {
        questions = result.data.questions;
        score.total = questions.length;

        if (currentMode === 'quiz') {
          renderQuestions();
        } else {
          renderFlashcards();
        }

        quizScoreBar.classList.remove('hidden');
        updateScoreBar();
        ctx.showToast(`${questions.length} questions generated!`, 'success');
      } else {
        const errorMsg = result?.error || 'Could not generate quiz questions.';
        quizContent.innerHTML = createEmptyState('⚠️', 'Generation Failed', errorMsg);
        ctx.showToast('Quiz generation failed.', 'error');
      }
    } catch (err) {
      quizContent.innerHTML = createEmptyState('❌', 'Error', err.message);
      ctx.showToast(`Error: ${err.message}`, 'error');
    } finally {
      btnGenerate.disabled = false;
      ctx.hideLoading();
    }
  }

  // ─── MCQ Rendering ───

  function renderQuestions() {
    quizContent.innerHTML = questions.map((q, idx) => `
      <div class="quiz-question-card" data-question-idx="${idx}">
        <div class="quiz-question-header">
          <span class="quiz-question-number">Q${idx + 1}</span>
          ${q.difficulty ? `<span class="quiz-difficulty ${q.difficulty}">${q.difficulty}</span>` : ''}
        </div>
        <div class="quiz-question-text">${escapeHtml(q.question)}</div>
        <div class="quiz-options">
          ${Object.entries(q.options).map(([letter, text]) => `
            <div class="quiz-option" data-question="${idx}" data-answer="${letter}">
              <span class="quiz-option-letter">${letter}</span>
              <span>${escapeHtml(text)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    // Bind click handlers
    quizContent.querySelectorAll('.quiz-option').forEach(option => {
      option.addEventListener('click', handleAnswer);
    });
  }

  function handleAnswer(e) {
    const option = e.currentTarget;
    const questionIdx = parseInt(option.dataset.question);
    const selectedAnswer = option.dataset.answer;
    const question = questions[questionIdx];
    const card = quizContent.querySelector(`[data-question-idx="${questionIdx}"]`);

    // Prevent re-answering
    if (card.querySelector('.quiz-explanation')) return;

    const correctAnswer = question.correct_answer;
    const options = card.querySelectorAll('.quiz-option');

    // Mark all options
    options.forEach(opt => {
      opt.style.pointerEvents = 'none';
      if (opt.dataset.answer === correctAnswer) {
        opt.classList.add('correct');
      } else if (opt.dataset.answer === selectedAnswer && selectedAnswer !== correctAnswer) {
        opt.classList.add('wrong');
      }
    });

    // Track score
    if (selectedAnswer === correctAnswer) {
      score.correct++;
    }
    updateScoreBar();

    // Show explanation
    if (question.explanation) {
      const explanationDiv = document.createElement('div');
      explanationDiv.className = 'quiz-explanation';
      explanationDiv.textContent = question.explanation;
      card.appendChild(explanationDiv);
    }
  }

  // ─── Flashcard Rendering ───

  function renderFlashcards() {
    quizContent.innerHTML = questions.map((q, idx) => `
      <div class="flashcard-container">
        <div class="flashcard" data-flashcard-idx="${idx}">
          <div class="flashcard-face flashcard-front">
            <span class="flashcard-label">Question ${idx + 1}</span>
            <div class="flashcard-text">${escapeHtml(q.question)}</div>
            <span class="flashcard-hint">Click to reveal answer</span>
          </div>
          <div class="flashcard-face flashcard-back">
            <span class="flashcard-label">Answer</span>
            <div class="flashcard-text" style="color: var(--success);">
              ${escapeHtml(q.correct_answer)}: ${escapeHtml(q.options[q.correct_answer])}
            </div>
            ${q.explanation ? `<div style="margin-top: 12px; font-size: 12px; color: var(--text-secondary); line-height: 1.5;">${escapeHtml(q.explanation)}</div>` : ''}
          </div>
        </div>
      </div>
    `).join('');

    // Bind flip handlers
    quizContent.querySelectorAll('.flashcard').forEach(card => {
      card.addEventListener('click', () => {
        card.classList.toggle('flipped');
      });
    });
  }

  // ─── Score ───

  function updateScoreBar() {
    quizScoreValue.textContent = `${score.correct} / ${score.total}`;
    const pct = score.total > 0 ? (score.correct / score.total) * 100 : 0;
    quizScoreFill.style.width = `${pct}%`;
  }

  // ─── Helpers ───

  function createEmptyState(icon, title, desc) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon">${icon}</div>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(desc)}</p>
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
