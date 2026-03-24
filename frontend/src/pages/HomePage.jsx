import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { unlockAudio } from '../hooks/useTTS'
import { createUser, prewarmLessons } from '../utils/api'

const INTRO_TEXT = `Namaste! Main CodeVedha hun — tumhara Python ka doost. Mera naam kya hai, yeh pehle tumhe batao. Apna naam bolo!`

const PHASES = {
  WAIT: 'wait',
  LOADING: 'loading',
  LISTENING: 'listening',
  CONFIRM: 'confirm',
  DONE: 'done'
}

export default function HomePage() {
  const navigate = useNavigate()
  const { sessionId, saveUsername, tts, stt } = useApp()

  const [phase, setPhase] = useState(PHASES.WAIT)
  const [spokenName, setSpokenName] = useState('')
  const [textInput, setTextInput] = useState('')
  const [countdown, setCountdown] = useState(5)
  const [statusMsg, setStatusMsg] = useState('Space dabao ya "Shuru Karo" button dabao')
  const [error, setError] = useState('')

  const countdownRef = useRef(null)
  const introBlobRef = useRef(null)
  const mainBtnRef = useRef(null)

  // Pre-fetch intro audio on mount
  useEffect(() => {
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: INTRO_TEXT, voice: 'nova' })
    })
      .then(r => r.ok ? r.blob() : null)
      .then(blob => { if (blob) introBlobRef.current = blob })
      .catch(() => {})
  }, [])

  // Focus main button on mount
  useEffect(() => {
    setTimeout(() => mainBtnRef.current?.focus(), 100)
  }, [])

  // Global keyboard handler
  useEffect(() => {
    const handler = (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (phase === PHASES.WAIT) {
          e.preventDefault()
          handleStart()
        } else if (phase === PHASES.LISTENING) {
          e.preventDefault()
          stt.stopListening()
        } else if (phase === PHASES.CONFIRM) {
          e.preventDefault()
          handleConfirm()
        }
      }
      if (e.key === 'Escape') {
        tts.stop()
        stt.stopListening()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [phase, spokenName])

  const startCountdown = useCallback(() => {
    setCountdown(5)
    countdownRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(countdownRef.current)
          stt.stopListening()
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }, [stt])

  const openMic = useCallback(() => {
    setPhase(PHASES.LISTENING)
    setStatusMsg('Ab apna naam bolo...')

    stt.startListening((finalText) => {
      clearInterval(countdownRef.current)
      if (finalText.trim()) {
        setSpokenName(finalText.trim())
        setPhase(PHASES.CONFIRM)
        setStatusMsg(`Kya tumhara naam "${finalText.trim()}" hai?`)
        tts.speak(`Kya tumhara naam ${finalText.trim()} hai? Confirm karne ke liye Space dabao.`)
      } else {
        setPhase(PHASES.WAIT)
        setStatusMsg('Naam sunai nahi diya. Dobara try karo.')
      }
    })

    startCountdown()
  }, [stt, tts, startCountdown])

  const handleStart = useCallback(() => {
    // Unlock audio synchronously inside click handler
    unlockAudio()
    setPhase(PHASES.LOADING)
    setStatusMsg('Taiyaar ho raha hun...')
    setError('')

    const playIntroAndOpenMic = async () => {
      try {
        let blob = introBlobRef.current
        if (!blob) {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: INTRO_TEXT, voice: 'nova' })
          })
          if (res.ok) blob = await res.blob()
        }

        if (blob) {
          const url = URL.createObjectURL(blob)
          const audio = new Audio()
          audio.src = url
          await new Promise((resolve) => {
            audio.onended = resolve
            audio.onerror = resolve
            audio.play().catch(resolve)
          })
          URL.revokeObjectURL(url)
        }
      } catch (e) {}

      openMic()
    }

    playIntroAndOpenMic()
  }, [openMic])

  const handleConfirm = useCallback(async () => {
    const name = spokenName || textInput.trim()
    if (!name) return

    setPhase(PHASES.DONE)
    setStatusMsg('Swagat hai, ' + name + '!')

    saveUsername(name)

    try {
      await createUser(name, sessionId)
    } catch (e) {}

    try {
      await prewarmLessons()
    } catch (e) {}

    await tts.speak(`Swagat hai ${name}! Chalo Python seekhte hain!`)
    navigate('/learn')
  }, [spokenName, textInput, saveUsername, sessionId, tts, navigate])

  const handleRetry = useCallback(() => {
    clearInterval(countdownRef.current)
    tts.stop()
    stt.stopListening()
    setSpokenName('')
    setPhase(PHASES.WAIT)
    setStatusMsg('Space dabao ya button dabao')
    setTimeout(() => mainBtnRef.current?.focus(), 100)
  }, [tts, stt])

  const handleTextSubmit = useCallback(() => {
    if (!textInput.trim()) return
    setSpokenName(textInput.trim())
    setPhase(PHASES.CONFIRM)
    setStatusMsg(`Kya tumhara naam "${textInput.trim()}" hai?`)
    tts.speak(`Kya tumhara naam ${textInput.trim()} hai? Confirm karne ke liye Space dabao.`)
  }, [textInput, tts])

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden"
      style={{ background: 'var(--ink)' }}
    >
      {/* Skip link */}
      <a href="#main-content" className="skip-link">Main content pe jao</a>

      {/* ARIA live region */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {statusMsg}
      </div>

      {/* Background glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(168,85,247,0.12) 0%, transparent 70%)'
        }}
      />

      {/* Main card */}
      <main
        id="main-content"
        className="relative z-10 flex flex-col items-center text-center px-6 max-w-lg w-full"
      >
        {/* Logo */}
        <div className="mb-8" aria-label="CodeVedha logo">
          <div
            className="text-6xl mb-4"
            aria-hidden="true"
            style={{ filter: 'drop-shadow(0 0 24px rgba(168,85,247,0.6))' }}
          >
            🎧
          </div>
          <h1
            className="gradient-text"
            style={{
              fontFamily: 'Syne, sans-serif',
              fontWeight: 800,
              fontSize: 'clamp(2.5rem, 8vw, 4rem)',
              lineHeight: 1.1
            }}
          >
            CodeVedha
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 8, fontSize: '1.05rem' }}>
            Python Seekho, Aawaz Se
          </p>
        </div>

        {/* Phase: WAIT */}
        {phase === PHASES.WAIT && (
          <div className="flex flex-col items-center gap-6 animate-fade-in w-full">
            <p style={{ color: 'var(--text)', fontSize: '1.1rem', lineHeight: 1.7 }}>
              Yeh platform visually impaired learners ke liye bana hai.
              Har cheez aawaz se seekho!
            </p>

            <button
              ref={mainBtnRef}
              className="btn-primary"
              style={{ fontSize: '1.25rem', padding: '18px 40px', minWidth: 200 }}
              onClick={handleStart}
              aria-label="Shuru Karo — Space ya Enter bhi daba sakte ho"
            >
              🎙 Shuru Karo
            </button>

            <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
              Space ya Enter bhi daba sakte ho
            </p>

            {/* Text input fallback — always visible */}
            <div className="w-full mt-2" role="group" aria-label="Ya text se naam likho">
              <p style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: 8 }}>
                Ya seedha naam likho:
              </p>
              <div className="flex gap-2 w-full">
                <input
                  type="text"
                  value={textInput}
                  onChange={e => setTextInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleTextSubmit() }}
                  placeholder="Apna naam yahan likho..."
                  aria-label="Apna naam likho"
                  style={{
                    flex: 1,
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    color: 'var(--text)',
                    padding: '12px 16px',
                    fontSize: '1rem',
                    outline: 'none'
                  }}
                  onFocus={e => (e.target.style.borderColor = 'var(--accent)')}
                  onBlur={e => (e.target.style.borderColor = 'var(--border)')}
                />
                <button
                  className="btn-secondary"
                  onClick={handleTextSubmit}
                  aria-label="Text naam submit karo"
                  disabled={!textInput.trim()}
                >
                  ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Phase: LOADING */}
        {phase === PHASES.LOADING && (
          <div className="flex flex-col items-center gap-6 animate-fade-in">
            <div className="wave-bars" aria-hidden="true">
              {[0,1,2,3,4].map(i => <div key={i} className="wave-bar" />)}
            </div>
            <p style={{ color: 'var(--text)', fontSize: '1.1rem' }}>
              {statusMsg}
            </p>
          </div>
        )}

        {/* Phase: LISTENING */}
        {phase === PHASES.LISTENING && (
          <div className="flex flex-col items-center gap-6 animate-fade-in">
            <button
              className="listening-pulse"
              style={{
                width: 96, height: 96, borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
                border: 'none', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '2.5rem'
              }}
              onClick={() => stt.stopListening()}
              aria-label={`Mic sun raha hai — rok ne ke liye dabao — ${countdown} second baaki`}
            >
              🎙
            </button>

            <p style={{ color: 'var(--accent)', fontSize: '1.2rem', fontWeight: 600 }}>
              Sun raha hun... {countdown}s
            </p>
            <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
              Space dabao ya button dabao rokne ke liye
            </p>

            <div className="wave-bars" aria-hidden="true">
              {[0,1,2,3,4].map(i => <div key={i} className="wave-bar" />)}
            </div>
          </div>
        )}

        {/* Phase: CONFIRM */}
        {phase === PHASES.CONFIRM && (
          <div className="flex flex-col items-center gap-6 animate-fade-in w-full">
            <p style={{ color: 'var(--text)', fontSize: '1.2rem' }}>
              Kya tumhara naam yeh hai?
            </p>
            <p
              className="gradient-text"
              style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '2rem' }}
            >
              {spokenName || textInput}
            </p>

            <div className="flex gap-4 flex-wrap justify-center">
              <button
                className="btn-primary"
                autoFocus
                onClick={handleConfirm}
                aria-label={`Haan, mera naam ${spokenName || textInput} hai — Space ya Enter`}
                style={{ minWidth: 140 }}
              >
                ✅ Haan!
              </button>
              <button
                className="btn-secondary"
                onClick={handleRetry}
                aria-label="Nahi, dobara bolunga"
                style={{ minWidth: 140 }}
              >
                🔄 Dobara
              </button>
            </div>

            {/* Edit name inline */}
            <div className="w-full">
              <p style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: 8 }}>
                Ya naam theek karo:
              </p>
              <div className="flex gap-2 w-full">
                <input
                  type="text"
                  value={textInput || spokenName}
                  onChange={e => setTextInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleTextSubmit() }}
                  aria-label="Naam edit karo"
                  style={{
                    flex: 1,
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    color: 'var(--text)',
                    padding: '12px 16px',
                    fontSize: '1rem'
                  }}
                />
                <button className="btn-secondary" onClick={handleTextSubmit} aria-label="Naam update karo">✓</button>
              </div>
            </div>
          </div>
        )}

        {/* Phase: DONE */}
        {phase === PHASES.DONE && (
          <div className="flex flex-col items-center gap-4 animate-fade-in">
            <div style={{ fontSize: '4rem' }}>🎉</div>
            <p
              className="gradient-text"
              style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1.5rem' }}
            >
              {statusMsg}
            </p>
            <p style={{ color: 'var(--muted)' }}>Lesson page load ho raha hai...</p>
          </div>
        )}

        {error && (
          <p
            role="alert"
            style={{ color: 'var(--danger)', marginTop: 16, fontSize: '0.9rem' }}
          >
            {error}
          </p>
        )}
      </main>

      {/* Bottom hint */}
      {phase === PHASES.WAIT && (
        <footer
          className="absolute bottom-6 text-center w-full px-4"
          style={{ color: 'var(--muted)', fontSize: '0.82rem' }}
        >
          <p>J aur F keys mein physical bump hai — kisi bhi waqt sawaal pooch sakte ho</p>
        </footer>
      )}
    </div>
  )
}
