# CodeVedha — Phase 1

Voice-first Python learning platform for visually impaired learners in India.

## Quick Start

### Backend

```bash
cd backend
python -m venv venv

# Windows:
venv\Scripts\activate
# Mac/Linux:
source venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173
```

---

## Phase 1 Demo Flow

1. **Visit** `http://localhost:5173`
2. **Press Space** → Intro audio plays → Mic opens
3. **Say your name** → 5-second countdown → Voxtral transcribes
4. **Confirm** with Space → Navigate to Learn page
5. **Lesson auto-starts** in Hinglish via TTS
6. **Press J or F** (keys with physical bumps) → Ask any doubt by voice
7. **Get answer** → Lesson resumes automatically
8. **Press Q** → Quiz tab → Space to start → 1–4 keys to answer
9. **Hear audio feedback** after each answer

---

## Keyboard Shortcuts (Learn Page)

| Key | Action |
|-----|--------|
| **J / F** | Interrupt lesson, open mic for question |
| **Space / Enter** | Primary action (start, confirm, submit) |
| **Escape** | Stop all audio |
| **R** | Replay last audio |
| **L** | Lesson tab |
| **Q** | Quiz tab |
| **X** | Code tab |
| **N** | Next module |
| **P** | Previous module |
| **H** | Help / shortcuts |
| **Alt+C** | Toggle high contrast |
| **Alt+1–4** | Font size |

---

## Architecture

```
backend/
  database/db.py          SQLite schema, init, context manager
  models/schemas.py       Pydantic models
  services/
    curriculum.py         5 Python modules
    prompts.py            Hinglish TUTOR/LESSON/QUIZ/ROUTER prompts
    difficulty.py         Auto level-up/down logic
  graph/
    state.py              TutorState TypedDict
    nodes.py              router/tutor/lesson/quiz nodes (Bytez SDK)
    graph.py              LangGraph compiled with AsyncSqliteSaver
  routes/
    lesson.py             SSE streaming, 24h cache, prewarm
    tutor.py              LangGraph chat with difficulty signals
    quiz.py               Quiz gen + result submission
    tts.py                Bytez tts-1-hd → MP3
    stt.py                Bytez Voxtral → transcript
    users.py, progress.py

frontend/src/
  hooks/useTTS.js         Chunk splitting, audio unlock, cancel
  hooks/useSTT.js         MediaRecorder → /api/stt
  utils/browserTTS.js     hi-IN voice fallback for status msgs
  utils/api.js            All API calls including SSE client
  context/AppContext.jsx  Global state, session UUID, TTS/STT
  pages/HomePage.jsx      Voice onboarding (wait→listen→confirm)
  pages/LearnPage.jsx     Sidebar + tabs + all keyboard shortcuts
  components/
    ModuleSidebar.jsx     Module nav, progress bar, status icons
    LessonView.jsx        SSE stream, J/F interrupt, voice Q&A
    QuizView.jsx          Audio quiz, 1-4 keys, score tracking
```

## Accessibility

- Every button: min 44×44px + descriptive aria-label
- Every AI response: auto-spoken via TTS
- Focus ring: 3px solid #a855f7, never removed
- Skip link as first element
- ARIA live regions for all dynamic content
- High contrast mode: black bg + #FFD700 text (persisted)
- J and F keys: interrupt lesson + open mic (physical bumps)
- No mouse required anywhere
