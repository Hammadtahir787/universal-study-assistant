/**
 * Chat Tab Component — components/chat.js
 * 
 * Provides a conversational AI chat interface where users can
 * ask questions about the extracted lecture content using
 * context injection (simple RAG approach).
 */

let ctx; // Shared context from sidepanel.js

const $ = (sel) => document.querySelector(sel);

export function initChat(context) {
  ctx = context;

  const chatInput = $('#chatInput');
  const chatSendBtn = $('#chatSendBtn');
  const chatMessages = $('#chatMessages');

  // Chat history for multi-turn conversations
  let chatHistory = [];

  // Send message on button click
  chatSendBtn.addEventListener('click', () => sendChatMessage());

  // Send on Enter (Shift+Enter for newline)
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });

  // Auto-resize textarea
  chatInput.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 80) + 'px';
  });

  async function sendChatMessage() {
    const question = chatInput.value.trim();
    if (!question) return;

    const state = ctx.getState();

    if (!state.extractedText) {
      ctx.showToast('Please extract page content first.', 'warning');
      return;
    }

    // Remove welcome message
    const welcome = chatMessages.querySelector('.chat-welcome');
    if (welcome) welcome.remove();

    // Add user message to UI
    appendMessage('user', question);
    chatHistory.push({ role: 'user', content: question });

    // Clear input
    chatInput.value = '';
    chatInput.style.height = 'auto';

    // Show typing indicator
    const typingEl = showTypingIndicator();

    // Disable input
    chatSendBtn.disabled = true;
    chatInput.disabled = true;

    try {
      const result = await ctx.sendMessage({
        action: 'API_CHAT',
        text: state.extractedText,
        question,
        history: chatHistory.slice(-10), // Last 10 messages for context
      });

      // Remove typing indicator
      if (typingEl?.parentNode) typingEl.remove();

      if (result?.success && result.data?.answer) {
        appendMessage('assistant', result.data.answer);
        chatHistory.push({ role: 'assistant', content: result.data.answer });
      } else {
        appendMessage('assistant', 'Sorry, I could not generate a response. Please try again.');
      }
    } catch (err) {
      if (typingEl?.parentNode) typingEl.remove();
      appendMessage('assistant', `Error: ${err.message}. Make sure the backend server is running.`);
      ctx.showToast(`Chat error: ${err.message}`, 'error');
    } finally {
      chatSendBtn.disabled = false;
      chatInput.disabled = false;
      chatInput.focus();
    }
  }

  function appendMessage(role, content) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${role}`;

    const avatar = document.createElement('div');
    avatar.className = 'chat-avatar';
    avatar.textContent = role === 'user' ? '👤' : '🤖';

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.innerHTML = formatMarkdown(content);

    messageDiv.appendChild(avatar);
    messageDiv.appendChild(bubble);
    chatMessages.appendChild(messageDiv);

    // Scroll to bottom
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function showTypingIndicator() {
    const typingDiv = document.createElement('div');
    typingDiv.className = 'chat-message assistant';
    typingDiv.innerHTML = `
      <div class="chat-avatar">🤖</div>
      <div class="chat-bubble">
        <div class="typing-dots">
          <span style="animation: typingDot 1.4s infinite; animation-delay: 0s;">●</span>
          <span style="animation: typingDot 1.4s infinite; animation-delay: 0.2s;">●</span>
          <span style="animation: typingDot 1.4s infinite; animation-delay: 0.4s;">●</span>
        </div>
      </div>
    `;
    chatMessages.appendChild(typingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // Add typing animation styles if not already present
    if (!document.querySelector('#typingStyles')) {
      const style = document.createElement('style');
      style.id = 'typingStyles';
      style.textContent = `
        .typing-dots { display: flex; gap: 4px; color: var(--text-muted); font-size: 16px; }
        @keyframes typingDot { 0%, 60%, 100% { opacity: 0.3; transform: translateY(0); } 30% { opacity: 1; transform: translateY(-4px); } }
      `;
      document.head.appendChild(style);
    }

    return typingDiv;
  }

  function formatMarkdown(text) {
    // Simple markdown formatting
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>')
      .replace(/^- (.*)/gm, '• $1');
  }
}
