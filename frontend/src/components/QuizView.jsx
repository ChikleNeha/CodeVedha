import { useState, useEffect, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'
import { getQuiz, submitQuizResult, updateProgress } from '../utils/api'
import { stopAllAudio, waitUntilDone } from '../hooks/useTTS'
import { MODULES } from '../data/curriculum.js'

const STATES = { IDLE: 'idle', LOADING: 'loading', QUESTION: 'question', RESULT: 'result', DONE: 'done' }

export default function QuizView() {
  const { sessionId, currentModule, difficultyLevel, setDifficultyLevel, tts } = useApp()

  const [uiState, setUiState] = useState(STATES.IDLE)
  const [questions, setQuestions] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [score, setScore] = useState(0)
  const [selected, setSelected] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [finalMessage, setFinalMessage] = useState('')
  const [wrongTopics, setWrongTopics] = useState([])

  // Refs to avoid stale closures
  const stateRef = useRef(STATES.IDLE)
  const questionsRef = useRef([])
  const idxRef = useRef(0)
  const scoreRef = useRef(0)
  const wrongTopicsRef = useRef([])

  const mod = MODULES.find(m => m.id === currentModule) || MODULES[0]

  // Reset on module change
  useEffect(() => {
    stopAllAudio()
    setUiState(STATES.IDLE)
    stateRef.current = STATES.IDLE
    setQuestions([])
    questionsRef.current = []
    setCurrentIdx(0)
    idxRef.current = 0
    setScore(0)
    scoreRef.current = 0
    setSelected(null)
    setFeedback(null)
    setWrongTopics([])
    wrongTopicsRef.current = []
  }, [currentModule])

  // Keyboard handler
  useEffect(() => {
    const handler = async (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea') return

      if ((e.key === ' ' || e.key === 'Enter') && stateRef.current === STATES.IDLE) {
        e.preventDefault()
        startQuiz()
      }

      if (stateRef.current === STATES.QUESTION) {
        const numKey = parseInt(e.key)
        if (numKey >= 1 && numKey <= 4) {
          e.preventDefault()
          const q = questionsRef.current[idxRef.current]
          if (q && numKey - 1 < q.options.length) {
            handleAnswer(numKey - 1)
          }
        }
      }

      if (e.key === 'Escape') stopAllAudio()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const startQuiz = useCallback(async () => {
    if (stateRef.current === STATES.LOADING) return
    setUiState(STATES.LOADING)
    stateRef.current = STATES.LOADING

    try {
      await tts.speak(`${mod.title} ka quiz shuru ho raha hai. ${difficultyLevel} level. Taiyaar ho jao!`)

      const data = await getQuiz(sessionId, currentModule, difficultyLevel)
      const qs = data.questions || []

      if (!qs.length) {
        await tts.speak('Quiz questions nahi mile. Dobara try karo.')
        setUiState(STATES.IDLE)
        stateRef.current = STATES.IDLE
        return
      }

      questionsRef.current = qs
      idxRef.current = 0
      scoreRef.current = 0
      wrongTopicsRef.current = []

      setQuestions(qs)
      setCurrentIdx(0)
      setScore(0)
      setSelected(null)
      setFeedback(null)
      setWrongTopics([])

      setUiState(STATES.QUESTION)
      stateRef.current = STATES.QUESTION

      // Speak first question
      await speakQuestion(qs, 0)
    } catch (err) {
      await tts.speak('Quiz load karne mein problem aayi.')
      setUiState(STATES.IDLE)
      stateRef.current = STATES.IDLE
    }
  }, [sessionId, currentModule, difficultyLevel, tts, mod])

  const speakQuestion = useCallback(async (qs, idx) => {
    const q = qs[idx]
    if (!q) return

    const optionText = q.options
      .map((opt, i) => `Option ${i + 1}: ${opt}`)
      .join('. ')

    const text = `Sawaal ${idx + 1} of ${qs.length}. ${q.question}. ${optionText}. 1 se 4 key dabao jawab dene ke liye.`
    await tts.speak(text)
  }, [tts])

  const handleAnswer = useCallback(async (optionIdx) => {
    if (stateRef.current !== STATES.QUESTION) return
    const qs = questionsRef.current
    const idx = idxRef.current
    const q = qs[idx]
    if (!q) return

    // Stop any playing audio first
    stopAllAudio()
    await new Promise(r => setTimeout(r, 100))

    const isCorrect = optionIdx === q.correct
    setSelected(optionIdx)

    if (isCorrect) {
      scoreRef.current += 1
      setScore(scoreRef.current)
      const msg = `✅ Bilkul sahi! ${q.explanation}`
      setFeedback({ correct: true, text: msg })
      await tts.speak(`Sahi jawab! ${q.explanation}`)
    } else {
      if (!wrongTopicsRef.current.includes(q.topic)) {
        wrongTopicsRef.current = [...wrongTopicsRef.current, q.topic]
        setWrongTopics(wrongTopicsRef.current)
      }
      const correctOpt = q.options[q.correct]
      const msg = `❌ Galat. Sahi jawab tha: ${correctOpt}. ${q.explanation}`
      setFeedback({ correct: false, text: msg })
      await tts.speak(`Galat. Sahi jawab tha ${correctOpt}. ${q.explanation}`)
    }

    // Wait for TTS to finish before advancing
    await new Promise(r => setTimeout(r, 800))
    await waitUntilDone(30000)

    // Advance to next question
    const nextIdx = idx + 1
    if (nextIdx < qs.length) {
      idxRef.current = nextIdx
      setCurrentIdx(nextIdx)
      setSelected(null)
      setFeedback(null)
      await speakQuestion(qs, nextIdx)
    } else {
      // Quiz done
      await finishQuiz()
    }
  }, [tts, speakQuestion])

  const finishQuiz = useCallback(async () => {
    stateRef.current = STATES.DONE
    setUiState(STATES.DONE)

    const total = questionsRef.current.length
    const sc = scoreRef.current
    const pct = Math.round((sc / total) * 100)

    let msg = ''
    if (pct >= 80) msg = `Zabardast! ${sc} mein se ${sc} — ${pct} percent! Bahut accha kiya!`
    else if (pct >= 60) msg = `Accha kiya! ${sc} of ${total} — ${pct} percent. Thodi aur practice karo.`
    else msg = `${sc} of ${total} — ${pct} percent. Koi baat nahi! Dobara practice karo.`

    setFinalMessage(msg)

    try {
      const result = await submitQuizResult({
        session_id: sessionId,
        module_id: currentModule,
        score: sc,
        total,
        wrong_topics: wrongTopicsRef.current,
        current_difficulty: difficultyLevel
      })

      if (result.changed && result.new_difficulty) {
        setDifficultyLevel(result.new_difficulty)
        msg += ` ${result.message}`
        setFinalMessage(msg)
      }

      await updateProgress({
        session_id: sessionId,
        module_id: currentModule,
        status: pct >= 60 ? 'completed' : 'in_progress',
        quiz_score: sc
      })
    } catch (e) {}

    await tts.speak(msg)
  }, [sessionId, currentModule, difficultyLevel, setDifficultyLevel, tts])

  const resetQuiz = useCallback(() => {
    stopAllAudio()
    setUiState(STATES.IDLE)
    stateRef.current = STATES.IDLE
    setSelected(null)
    setFeedback(null)
    setFinalMessage('')
  }, [])

  const q = questions[currentIdx]

  return (
    <div
      style={{ padding: '24px', maxWidth: 700, margin: '0 auto' }}
      role="region"
      aria-label="Quiz section"
      aria-live="polite"
    >
      {/* IDLE */}
      {uiState === STATES.IDLE && (
        <div style={{ textAlign: 'center', paddingTop: 40 }}>
          <div style={{ fontSize: '3rem', marginBottom: 16 }} aria-hidden="true">🧠</div>
          <h2 style={{
            fontFamily: 'Syne, sans-serif', fontWeight: 700,
            fontSize: '1.5rem', color: 'var(--text)', marginBottom: 8
          }}>
            {mod.title} — Quiz
          </h2>
          <p style={{ color: 'var(--muted)', marginBottom: 32, lineHeight: 1.7 }}>
            5 sawaal honge. 1–4 keys se jawab do ya click karo.
            Audio mein sawaal sunoge.
          </p>
          <button
            className="btn-primary"
            autoFocus
            onClick={startQuiz}
            aria-label="Quiz shuru karo — Space ya Enter"
            style={{ fontSize: '1.1rem', padding: '16px 36px' }}
          >
            🚀 Quiz Shuru Karo
          </button>
          <p style={{ color: 'var(--muted)', fontSize: '0.82rem', marginTop: 12 }}>
            Space ya Enter bhi daba sakte ho
          </p>
        </div>
      )}

      {/* LOADING */}
      {uiState === STATES.LOADING && (
        <div style={{ textAlign: 'center', paddingTop: 60 }}>
          <div className="wave-bars" style={{ justifyContent: 'center', marginBottom: 16 }} aria-hidden="true">
            {[0,1,2,3,4].map(i => <div key={i} className="wave-bar" />)}
          </div>
          <p style={{ color: 'var(--muted)' }}>Quiz taiyaar ho raha hai...</p>
        </div>
      )}

      {/* QUESTION */}
      {uiState === STATES.QUESTION && q && (
        <div className="animate-fade-in">
          {/* Progress */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
                Sawaal {currentIdx + 1} of {questions.length}
              </span>
              <span style={{ color: 'var(--accent)', fontSize: '0.85rem', fontWeight: 600 }}>
                Score: {score}
              </span>
            </div>
            <div style={{ height: 4, background: 'var(--border)', borderRadius: 2 }}>
              <div style={{
                height: '100%',
                width: `${((currentIdx + 1) / questions.length) * 100}%`,
                background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
                borderRadius: 2, transition: 'width 0.4s'
              }} />
            </div>
          </div>

          {/* Question */}
          <div
            style={{
              background: 'var(--card)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              padding: '24px',
              marginBottom: 24
            }}
          >
            <p style={{
              color: 'var(--text)',
              fontSize: '1.1rem',
              lineHeight: 1.8,
              margin: 0,
              fontWeight: 500
            }}>
              {q.question}
            </p>
          </div>

          {/* Feedback banner */}
          {feedback && (
            <div
              role="alert"
              style={{
                padding: '16px 20px',
                borderRadius: 12,
                marginBottom: 20,
                background: feedback.correct
                  ? 'linear-gradient(135deg, rgba(74,222,128,0.15), rgba(34,197,94,0.1))'
                  : 'linear-gradient(135deg, rgba(255,95,95,0.15), rgba(239,68,68,0.1))',
                border: `1px solid ${feedback.correct ? 'rgba(74,222,128,0.3)' : 'rgba(255,95,95,0.3)'}`,
                color: feedback.correct ? '#4ade80' : '#ff5f5f',
                fontSize: '0.95rem',
                lineHeight: 1.7
              }}
            >
              {feedback.text}
            </div>
          )}

          {/* Options */}
          <div
            role="group"
            aria-label="Jawab ke options — 1 se 4 key dabao"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {q.options.map((opt, i) => {
              const isSelected = selected === i
              const isCorrect = i === q.correct
              const showResult = selected !== null

              let bgStyle = { background: 'var(--card)' }
              let borderColor = 'var(--border)'
              let textColor = 'var(--text)'

              if (showResult) {
                if (isCorrect) {
                  bgStyle = { background: 'rgba(74,222,128,0.12)' }
                  borderColor = '#4ade80'
                  textColor = '#4ade80'
                } else if (isSelected && !isCorrect) {
                  bgStyle = { background: 'rgba(255,95,95,0.12)' }
                  borderColor = '#ff5f5f'
                  textColor = '#ff5f5f'
                }
              }

              return (
                <button
                  key={i}
                  onClick={() => handleAnswer(i)}
                  disabled={selected !== null}
                  aria-label={`Option ${i + 1}: ${opt}${showResult && isCorrect ? ' — sahi jawab' : ''}${showResult && isSelected && !isCorrect ? ' — galat jawab' : ''}`}
                  style={{
                    ...bgStyle,
                    border: `2px solid ${borderColor}`,
                    borderRadius: 12,
                    padding: '14px 20px',
                    textAlign: 'left',
                    cursor: selected !== null ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    transition: 'all 0.2s',
                    minHeight: 56,
                    color: textColor
                  }}
                >
                  <span style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: showResult
                      ? (isCorrect ? 'rgba(74,222,128,0.2)' : isSelected ? 'rgba(255,95,95,0.2)' : 'var(--border)')
                      : 'var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.85rem', fontWeight: 700, flexShrink: 0,
                    color: textColor
                  }}>
                    {showResult && isCorrect ? '✓' : showResult && isSelected ? '✗' : i + 1}
                  </span>
                  <span style={{ fontSize: '0.95rem', lineHeight: 1.5 }}>{opt}</span>
                </button>
              )
            })}
          </div>

          <p style={{ color: 'var(--muted)', fontSize: '0.78rem', marginTop: 16, textAlign: 'center' }}>
            Keyboard: 1, 2, 3, ya 4 press karo
          </p>
        </div>
      )}

      {/* DONE */}
      {uiState === STATES.DONE && (
        <div style={{ textAlign: 'center', paddingTop: 32 }} className="animate-fade-in">
          <div style={{ fontSize: '3.5rem', marginBottom: 16 }} aria-hidden="true">
            {scoreRef.current / (questionsRef.current.length || 1) >= 0.8 ? '🏆' :
             scoreRef.current / (questionsRef.current.length || 1) >= 0.6 ? '🎉' : '💪'}
          </div>

          <h2 style={{
            fontFamily: 'Syne, sans-serif', fontWeight: 700,
            fontSize: '1.6rem', color: 'var(--text)', marginBottom: 8
          }}>
            Quiz Complete!
          </h2>

          <p
            style={{
              fontSize: '3rem', fontWeight: 800, fontFamily: 'Syne, sans-serif',
              background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
              WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
              backgroundClip: 'text', marginBottom: 8
            }}
          >
            {scoreRef.current}/{questionsRef.current.length}
          </p>

          <p style={{ color: 'var(--text)', lineHeight: 1.7, marginBottom: 32, maxWidth: 420, margin: '0 auto 32px' }}>
            {finalMessage}
          </p>

          {wrongTopics.length > 0 && (
            <div style={{
              background: 'rgba(255,179,71,0.1)',
              border: '1px solid rgba(255,179,71,0.3)',
              borderRadius: 12,
              padding: '16px 20px',
              marginBottom: 24,
              textAlign: 'left'
            }}>
              <p style={{ color: 'var(--warning)', fontWeight: 600, marginBottom: 8 }}>
                Yeh topics aur practice karo:
              </p>
              <p style={{ color: 'var(--text)', fontSize: '0.9rem' }}>
                {wrongTopics.join(', ')}
              </p>
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              className="btn-primary"
              autoFocus
              onClick={startQuiz}
              aria-label="Quiz dobara do"
            >
              🔄 Dobara Quiz Do
            </button>
            <button
              className="btn-secondary"
              onClick={resetQuiz}
              aria-label="Quiz band karo"
            >
              Wapas Jao
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
