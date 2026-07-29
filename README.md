# Universal LMS AI Study Assistant

A powerful, production-ready Chrome Extension and FastAPI backend that brings AI study tools directly into your university LMS (Canvas, Moodle, Blackboard, etc.).

## Features

- **Contextual Extraction:** Automatically detects and extracts lecture text and embedded PDFs from your LMS.
- **AI Summaries:** Generates structured study guides with key concepts, LaTeX formulas, definitions, and memory mnemonics.
- **Interactive Quizzes:** Generates MCQs and Flashcards to test your knowledge.
- **RAG Chat:** Ask questions directly against your lecture materials.
- **CGPA Calculator:** Track your grades and predict the GPA needed for future semesters to hit your target.
- **Bulk Downloader:** Scans the page for lecture files (PDF, PPTX, DOCX) and downloads them with one click.

## Architecture

- **Frontend:** Manifest V3 Chrome Extension (Vanilla JS, CSS) using Side Panel API and Offscreen Documents (pdf.js).
- **Backend:** FastAPI (Python), async endpoints, CORS enabled.
- **LLM Orchestration:** LangChain `with_fallbacks` router (Groq -> Gemini -> OpenAI -> Anthropic).
- **Caching:** Redis via SHA-256 text hashing.

---

## Getting Started

### 1. Backend Setup

1. Navigate to the `backend` directory.
2. Create a virtual environment and install dependencies:
   ```bash
   cd backend
   python -m venv venv
   # Windows: venv\Scripts\activate
   # Mac/Linux: source venv/bin/activate
   pip install -r requirements.txt
   ```
3. Copy `.env.example` to `.env` and add your API keys:
   ```bash
   cp .env.example .env
   ```
4. Start Redis (requires Docker or a local Redis installation):
   ```bash
   docker run -d -p 6379:6379 redis
   ```
5. Run the FastAPI server:
   ```bash
   uvicorn main:app --reload --port 8000
   ```

### 2. Extension Setup

1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top right corner).
3. Click **Load unpacked** and select the `extension` folder in this repository.
4. Ensure you have the `pdf.js` library files in `extension/lib/`:
   - Download `pdf.min.mjs` and `pdf.worker.min.mjs` from the [pdf.js releases](https://github.com/mozilla/pdf.js/releases) and place them in the `extension/lib/` folder.
5. Click the extension icon in your toolbar to open the popup, then click **Open Study Panel**.

### 3. Usage

1. Navigate to a lecture page in your LMS.
2. Click **Extract Page Content** in the side panel.
3. Once extracted, switch between the Summary, Quiz, and Chat tabs to interact with your AI study assistant!
