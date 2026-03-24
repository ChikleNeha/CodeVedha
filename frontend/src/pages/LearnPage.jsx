import { useState, useEffect, useCallback, useRef } from 'react'
import { useApp } from '../context/AppContext'
import { stopAllAudio } from '../hooks/useTTS'
import { browserStop } from '../utils/browserTTS'
import { getProgress, updateProgress } from '../utils/api'
import ModuleSidebar from '../components/ModuleSidebar'
import LessonView from '../components/LessonView'
import QuizView from '../components/QuizView'
import { MODULES, SHORTCUTS, DIFFICULTY_LABELS } from '../data/curriculum.js'

const TABS = { LESSON: 'lesson', QUIZ: 'quiz', CODE: 'code' }

export default function LearnPage() {
  const {
    username, sessionId, currentModule, setCurrentModule,
    difficultyLevel, isHighContrast, toggleHighContrast,
    changeFontSize, fontSize, replayLast, tts
  } = useApp()

  const [activeTab, setActiveTab] = useState(TABS.LESSON)
  const [progress, setProgress] = useState([])
  const [showHelp, setShowHelp] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const activeTabRef = useRef(TABS.LESSON)
  const currentModuleRef = useRef(currentModule)

  // Sync refs
  useEffect(() => { activeTabRef.current = activeTab }, [activeTab])
  useEffect(() => { currentModuleRef.current = currentModule }, [currentModule])

  // Load progress
  useEffect(() => {
    if (sessionId) {
      getProgress(sessionId)
        .then(data => setProgress(Array.isArray(data) ? data : []))
        .catch(() => {})
    }
  }, [sessionId, currentModule])

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase()
      const isTyping = tag === 'input' || tag === 'textarea'
      const mod = currentModuleRef.current

      if (e.key === 'Escape') {
        stopAllAudio()
        browserStop()
        setShowHelp(false)
      }

      if (isTyping) return

      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault()
        setActiveTab(TABS.LESSON)
        tts.speak('Lesson tab')
      }
      if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault()
        setActiveTab(TABS.QUIZ)
        tts.speak('Quiz tab')
      }
      if (e.key === 'x' || e.key === 'X') {
        e.preventDefault()
        setActiveTab(TABS.CODE)
        tts.speak('Code tab')
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        replayLast()
      }
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault()
        setShowHelp(prev => !prev)
        if (!showHelp) tts.speak('Shortcut help khula. Escape se band karo.')
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        const next = Math.min(5, mod + 1)
        if (next !== mod) {
          setCurrentModule(next)
          const nextMod = MODULES.find(m => m.id === next)
          if (nextMod) tts.speak(`${nextMod.icon} ${nextMod.title}`)
        }
      }
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault()
        const prev = Math.max(1, mod - 1)
        if (prev !== mod) {
          setCurrentModule(prev)
          const prevMod = MODULES.find(m => m.id === prev)
          if (prevMod) tts.speak(`${prevMod.icon} ${prevMod.title}`)
        }
      }
      if (e.altKey && e.key === 'c') {
        e.preventDefault()
        toggleHighContrast()
        tts.speak(isHighContrast ? 'High contrast off' : 'High contrast on')
      }
      if (e.altKey && ['1','2','3','4'].includes(e.key)) {
        e.preventDefault()
        const size = parseInt(e.key) - 1
        changeFontSize(size)
        tts.speak(`Font size ${e.key}`)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isHighContrast, toggleHighContrast, changeFontSize, replayLast, tts, setCurrentModule, showHelp])

  const currentMod = MODULES.find(m => m.id === currentModule) || MODULES[0]

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: 'var(--ink)',
        color: 'var(--text)',
        overflow: 'hidden'
      }}
    >
      {/* Skip link */}
      <a href="#learn-main" className="skip-link">Main content pe jao</a>

      {/* ARIA live regions */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" id="cv-status" />
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only" id="cv-alert" />

      {/* Top nav bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 20px',
          height: 56,
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          flexShrink: 0,
          zIndex: 20
        }}
      >
        {/* Logo */}
        <div
          style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: '1.15rem' }}
          aria-label="CodeVedha"
        >
          <span className="gradient-text">CodeVedha</span>
        </div>

        {/* Sidebar toggle */}
        <button
          onClick={() => setSidebarOpen(p => !p)}
          aria-label={sidebarOpen ? 'Sidebar band karo' : 'Sidebar kholo'}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--muted)',
            padding: '6px 10px',
            cursor: 'pointer',
            fontSize: '1rem',
            minHeight: 36
          }}
        >
          ☰
        </button>

        {/* Tab buttons */}
        <nav
          aria-label="Content tabs"
          style={{ display: 'flex', gap: 4, marginLeft: 8 }}
        >
          {[
            { id: TABS.LESSON, label: '📖 Lesson', key: 'L' },
            { id: TABS.QUIZ, label: '🧠 Quiz', key: 'Q' },
            { id: TABS.CODE, label: '💻 Code', key: 'X' }
          ].map(tab => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              aria-label={`${tab.label} tab — keyboard shortcut ${tab.key}`}
              style={{
                background: activeTab === tab.id
                  ? 'linear-gradient(135deg, rgba(168,85,247,0.2), rgba(236,72,153,0.15))'
                  : 'transparent',
                border: activeTab === tab.id ? '1px solid var(--accent)' : '1px solid transparent',
                borderRadius: 8,
                color: activeTab === tab.id ? 'var(--accent)' : 'var(--muted)',
                padding: '6px 14px',
                cursor: 'pointer',
                fontFamily: 'DM Sans, sans-serif',
                fontWeight: activeTab === tab.id ? 600 : 400,
                fontSize: '0.85rem',
                minHeight: 36,
                transition: 'all 0.15s'
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* User + difficulty */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {username && (
            <span style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>
              👤 {username}
            </span>
          )}
          <span
            style={{
              background: 'rgba(168,85,247,0.15)',
              border: '1px solid rgba(168,85,247,0.3)',
              borderRadius: 20,
              padding: '3px 10px',
              fontSize: '0.78rem',
              color: 'var(--accent)'
            }}
            aria-label={`Difficulty level: ${DIFFICULTY_LABELS[difficultyLevel] || difficultyLevel}`}
          >
            {DIFFICULTY_LABELS[difficultyLevel] || difficultyLevel}
          </span>
        </div>

        {/* Help button */}
        <button
          onClick={() => setShowHelp(p => !p)}
          aria-label="Keyboard shortcuts help — H key"
          aria-expanded={showHelp}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--muted)',
            padding: '6px 12px',
            cursor: 'pointer',
            fontSize: '0.82rem',
            minHeight: 36
          }}
        >
          ? Help
        </button>

        {/* High contrast toggle */}
        <button
          onClick={toggleHighContrast}
          aria-label={isHighContrast ? 'High contrast band karo — Alt+C' : 'High contrast on karo — Alt+C'}
          aria-pressed={isHighContrast}
          style={{
            background: isHighContrast ? 'var(--accent)' : 'transparent',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: isHighContrast ? 'white' : 'var(--muted)',
            padding: '6px 12px',
            cursor: 'pointer',
            fontSize: '0.82rem',
            minHeight: 36
          }}
        >
          ◑ Contrast
        </button>
      </header>

      {/* Body: sidebar + content */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Sidebar */}
        {sidebarOpen && (
          <ModuleSidebar
            progress={progress}
            onModuleSelect={() => setActiveTab(TABS.LESSON)}
          />
        )}

        {/* Main content */}
        <main
          id="learn-main"
          tabIndex={-1}
          style={{
            flex: 1,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--ink)'
          }}
          aria-label={`${currentMod.title} — ${activeTab} view`}
        >
          {activeTab === TABS.LESSON && <LessonView key={`lesson-${currentModule}`} />}
          {activeTab === TABS.QUIZ && <QuizView key={`quiz-${currentModule}`} />}
          {activeTab === TABS.CODE && (
            <div style={{ padding: 32, textAlign: 'center', paddingTop: 80 }}>
              <div style={{ fontSize: '3rem', marginBottom: 16 }} aria-hidden="true">💻</div>
              <h2 style={{
                fontFamily: 'Syne, sans-serif', fontWeight: 700,
                fontSize: '1.4rem', color: 'var(--text)', marginBottom: 12
              }}>
                Code Editor
              </h2>
              <p style={{ color: 'var(--muted)', lineHeight: 1.7, maxWidth: 400, margin: '0 auto' }}>
                Code execution Phase 2 mein aayega. Abhi Lesson aur Quiz try karo!
              </p>
            </div>
          )}
        </main>
      </div>

      {/* HELP OVERLAY */}
      {showHelp && (
        <div
          role="dialog"
          aria-label="Keyboard shortcuts"
          aria-modal="true"
          style={{
            position: 'fixed', inset: 0, zIndex: 100,
            background: 'rgba(0,0,0,0.7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowHelp(false) }}
        >
          <div style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 20,
            padding: '32px',
            maxWidth: 520,
            width: '100%',
            maxHeight: '80vh',
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }}>
              <h2 style={{
                fontFamily: 'Syne, sans-serif', fontWeight: 700,
                fontSize: '1.3rem', color: 'var(--text)', margin: 0
              }}>
                Keyboard Shortcuts
              </h2>
              <button
                onClick={() => setShowHelp(false)}
                autoFocus
                aria-label="Help band karo"
                style={{
                  background: 'transparent', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--muted)', padding: '4px 12px',
                  cursor: 'pointer', minHeight: 36
                }}
              >
                ✕
              </button>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse' }} role="table" aria-label="Shortcut list">
              <tbody>
                {SHORTCUTS.map((s, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '10px 0', width: '35%' }}>
                      <kbd style={{
                        background: 'var(--border)',
                        borderRadius: 6,
                        padding: '3px 10px',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '0.82rem',
                        color: 'var(--accent)'
                      }}>
                        {s.key}
                      </kbd>
                    </td>
                    <td style={{
                      padding: '10px 0',
                      color: 'var(--text)',
                      fontSize: '0.88rem',
                      lineHeight: 1.5
                    }}>
                      {s.action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p style={{ color: 'var(--muted)', fontSize: '0.8rem', marginTop: 20, textAlign: 'center' }}>
              Escape dabao ya bahar click karo band karne ke liye
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
