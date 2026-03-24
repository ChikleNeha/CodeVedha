import { useState, useEffect, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'
import { streamLesson, chat } from '../utils/api'
import { stopAllAudio, waitUntilDone } from '../hooks/useTTS'
import { browserSpeak, browserStop } from '../utils/browserTTS'
import { MODULES } from '../data/curriculum.js'

export default function LessonView() {
  const { sessionId, currentModule, difficultyLevel, setDifficultyLevel, tts, stt } = useApp()

  const [lessonText, setLessonText] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [streamStatus, setStreamStatus] = useState('')
  const [chatHistory, setChatHistory] = useState([])
  const [isInterrupted, setIsInterrupted] = useState(false)
  const [interruptInput, setInterruptInput] = useState('')
  const [isAnswering, setIsAnswering] = useState(false)

  const cancelStreamRef = useRef(null)
  const isListeningRef = useRef(false)
  const cancelledRef = useRef(false)
  const resumeFromRef = useRef(0)
  const chatEndRef = useRef(null)
  const interruptInputRef = useRef(null)
  const moduleRef = useRef(currentModule)

  const mod = MODULES.find(m => m.id === currentModule) || MODULES[0]

  // Reset and restart lesson when module changes
  useEffect(() => {
    moduleRef.current = currentModule
    cancelledRef.current = true
    stopAllAudio()
    browserStop()
    if (cancelStreamRef.current) cancelStreamRef.current()

    setLessonText('')
    setChatHistory([])
    setIsInterrupted(false)
    setIsAnswering(false)
    setStreamStatus('')
    cancelledRef.current = false

    startLesson()
  }, [currentModule])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase()
      const isTyping = tag === 'input' || tag === 'textarea'

      if ((e.key === 'j' || e.key === 'J' || e.key === 'f' || e.key === 'F') && !isTyping) {
        e.preventDefault()
        if (!isListeningRef.current && !isAnswering) {
          handleInterrupt()
        }
      }

      if (e.key === 'Escape') {
        stopAllAudio()
        browserStop()
        stt.stopListening()
        isListeningRef.current = false
      }

      if ((e.key === ' ' || e.key === 'Enter') && !isTyping) {
        if (isListeningRef.current) {
          e.preventDefault()
          stt.stopListening()
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isAnswering])

  const startLesson = useCallback(() => {
    if (cancelledRef.current) return
    setIsStreaming(true)
    setLessonText('')
    setStreamStatus('Lesson load ho rahi hai...')
    browserSpeak('Lesson shuru ho rahi hai...')

    let accumulated = ''

    const cancel = streamLesson(sessionId, currentModule, difficultyLevel, {
      onStatus: (msg) => {
        setStreamStatus(msg)
        browserSpeak(msg)
      },
      onChunk: (chunk) => {
        if (cancelledRef.current) return
        accumulated += ' ' + chunk
        setLessonText(accumulated.trim())
      },
      onDone: async (event) => {
        setIsStreaming(false)
        setStreamStatus('')
        if (cancelledRef.current) return
        resumeFromRef.current = 0
        // Speak the full lesson via TTS
        await tts.speak(accumulated.trim())
      },
      onError: (err) => {
        setIsStreaming(false)
        setStreamStatus('Lesson load karne mein error aayi.')
        browserSpeak('Lesson load karne mein error aayi. Dobara try karo.')
      }
    })

    cancelStreamRef.current = cancel
  }, [sessionId, currentModule, difficultyLevel, tts])

  const handleInterrupt = useCallback(async () => {
    if (isListeningRef.current) return

    // Stop all audio immediately
    stopAllAudio()
    browserStop()
    cancelledRef.current = true
    isListeningRef.current = true
    setIsInterrupted(true)

    // Small gap
    await new Promise(r => setTimeout(r, 100))

    // Speak "Haan bolo?" via TTS
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Haan bolo? Kya sawaal hai?', voice: 'nova' })
      })
      if (res.ok) {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const audio = new Audio()
        audio.src = url
        await new Promise(r => { audio.onended = r; audio.onerror = r; audio.play().catch(r) })
        URL.revokeObjectURL(url)
      }
    } catch (e) {}

    await new Promise(r => setTimeout(r, 300))

    // Focus on interrupt input
    interruptInputRef.current?.focus()

    // Auto-open mic
    stt.startListening(async (transcript) => {
      isListeningRef.current = false
      if (transcript.trim()) {
        setInterruptInput('')
        await submitQuestion(transcript.trim())
      } else {
        setIsInterrupted(false)
        isListeningRef.current = false
      }
    })
  }, [stt, isAnswering])

  const submitQuestion = useCallback(async (question) => {
    if (!question.trim()) return

    stopAllAudio()
    setIsAnswering(true)
    isListeningRef.current = false

    const newHistory = [...chatHistory, { role: 'user', content: question }]
    setChatHistory(newHistory)
    setInterruptInput('')

    requestAnimationFrame(() => {
      if (chatEndRef.current) chatEndRef.current.scrollTop = chatEndRef.current.scrollHeight
    })

    try {
      const result = await chat(
        sessionId,
        currentModule,
        question,
        difficultyLevel,
        lessonText.slice(0, 500)
      )

      const answer = result.response || 'Samajh nahi aaya, dobara poocho.'

      if (result.difficulty && result.difficulty !== difficultyLevel) {
        setDifficultyLevel(result.difficulty)
      }

      setChatHistory(prev => [...prev, { role: 'assistant', content: answer }])

      requestAnimationFrame(() => {
        if (chatEndRef.current) chatEndRef.current.scrollTop = chatEndRef.current.scrollHeight
      })

      setIsAnswering(false)

      // Speak answer
      await new Promise(r => setTimeout(r, 800))
      await tts.speak(answer)
      await waitUntilDone(60000)

      // Resume lesson after answer
      setIsInterrupted(false)
      cancelledRef.current = false

      await new Promise(r => setTimeout(r, 500))
      if (!cancelledRef.current) {
        const remainingText = lessonText.slice(resumeFromRef.current)
        if (remainingText.trim()) {
          await tts.speak('Theek hai, lesson continue karte hain. ' + remainingText)
        }
      }

    } catch (err) {
      setIsAnswering(false)
      setChatHistory(prev => [...prev, { role: 'assistant', content: 'Kuch gadbad ho gayi. Dobara try karo.' }])
    }
  }, [chatHistory, sessionId, currentModule, difficultyLevel, lessonText, tts])

  const handleInterruptSubmit = useCallback(() => {
    const q = interruptInput.trim()
    if (!q) return
    stt.stopListening()
    isListeningRef.current = false
    submitQuestion(q)
  }, [interruptInput, submitQuestion, stt])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      {/* Header */}
      <div style={{
        padding: '16px 24px',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        background: 'var(--surface)',
        flexShrink: 0
      }}>
        <span style={{ fontSize: '1.4rem' }} aria-hidden="true">{mod.icon}</span>
        <div>
          <h2 style={{
            fontFamily: 'Syne, sans-serif',
            fontWeight: 700,
            fontSize: '1.1rem',
            color: 'var(--text)',
            margin: 0
          }}>
            {mod.title}
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: 0 }}>
            Level: {difficultyLevel} · J/F se sawaal poochho
          </p>
        </div>

        {isStreaming && (
          <div className="wave-bars" aria-hidden="true" style={{ marginLeft: 'auto' }}>
            {[0,1,2,3,4].map(i => <div key={i} className="wave-bar" style={{ width: 3, gap: 2 }} />)}
          </div>
        )}
      </div>

      {/* Lesson text area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px',
          paddingBottom: isInterrupted ? '320px' : '24px',
          transition: 'padding-bottom 0.3s'
        }}
        ref={chatEndRef}
        role="region"
        aria-label="Lesson content"
        aria-live="polite"
      >
        {/* Status */}
        {streamStatus && (
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: 16, fontStyle: 'italic' }}>
            {streamStatus}
          </p>
        )}

        {/* Lesson text */}
        {lessonText && (
          <div
            style={{
              color: 'var(--text)',
              lineHeight: 1.9,
              fontSize: '1.05rem',
              fontFamily: 'DM Sans, sans-serif',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word'
            }}
            aria-label="Lesson text"
          >
            {lessonText}
            {isStreaming && <span className="cursor-blink" aria-hidden="true" />}
          </div>
        )}

        {/* Chat history */}
        {chatHistory.length > 0 && (
          <div
            style={{ marginTop: 32, borderTop: '1px solid var(--border)', paddingTop: 24 }}
            role="log"
            aria-label="Sawaal aur jawab"
          >
            <h3 style={{
              color: 'var(--muted)',
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              marginBottom: 16
            }}>
              Tumhare Sawaal
            </h3>

            {chatHistory.map((msg, i) => (
              <div
                key={i}
                style={{
                  marginBottom: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start'
                }}
              >
                <div style={{
                  maxWidth: '85%',
                  padding: '12px 16px',
                  borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                  background: msg.role === 'user'
                    ? 'linear-gradient(135deg, rgba(168,85,247,0.3), rgba(236,72,153,0.2))'
                    : 'var(--card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: '0.95rem',
                  lineHeight: 1.7
                }}>
                  <p style={{ margin: 0 }}>{msg.content}</p>
                </div>
                <span style={{ color: 'var(--muted)', fontSize: '0.72rem', marginTop: 4 }}>
                  {msg.role === 'user' ? '🎙 Tumhara sawaal' : '🤖 Tutor'}
                </span>
              </div>
            ))}

            {isAnswering && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: '0.9rem' }}>
                <div className="wave-bars" aria-hidden="true">
                  {[0,1,2].map(i => <div key={i} className="wave-bar" style={{ width: 3 }} />)}
                </div>
                Tutor soch raha hai...
              </div>
            )}
          </div>
        )}
      </div>

      {/* INTERRUPT PANEL — floats at bottom when active */}
      {isInterrupted && (
        <div
          role="dialog"
          aria-label="Sawaal poochho — mic khula hai"
          aria-modal="false"
          style={{
            position: 'absolute',
            bottom: 0, left: 0, right: 0,
            background: 'var(--surface)',
            borderTop: '2px solid var(--accent)',
            padding: '20px 24px',
            zIndex: 10
          }}
        >
          {/* Mic button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
            <button
              className={stt.isListening ? 'listening-pulse' : ''}
              onClick={stt.isListening ? stt.stopListening : () => stt.startListening(async (t) => {
                if (t.trim()) { isListeningRef.current = false; await submitQuestion(t.trim()) }
              })}
              aria-label={stt.isListening ? 'Mic band karo — Space' : 'Mic shuru karo'}
              style={{
                width: 64, height: 64, borderRadius: '50%',
                background: stt.isListening
                  ? 'linear-gradient(135deg, var(--accent), var(--accent2))'
                  : 'var(--card)',
                border: stt.isListening ? 'none' : '2px solid var(--border)',
                cursor: 'pointer', fontSize: '1.6rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, color: 'white'
              }}
            >
              🎙
            </button>

            <div style={{ flex: 1 }}>
              <p style={{
                color: stt.isListening ? 'var(--accent)' : 'var(--text)',
                fontWeight: 600, margin: 0, fontSize: '1rem'
              }}>
                {stt.isListening ? 'Sun raha hun... Space dabao rokne ke liye' : 'Sawaal poochho'}
              </p>
              {stt.transcript && (
                <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '4px 0 0' }}>
                  {stt.transcript}
                </p>
              )}
            </div>

            <button
              onClick={() => {
                stopAllAudio()
                stt.stopListening()
                setIsInterrupted(false)
                cancelledRef.current = false
                isListeningRef.current = false
              }}
              aria-label="Interrupt panel band karo"
              style={{
                background: 'transparent', border: '1px solid var(--border)',
                borderRadius: 8, color: 'var(--muted)', padding: '8px 12px',
                cursor: 'pointer', fontSize: '0.85rem', minHeight: 44
              }}
            >
              ✕ Band Karo
            </button>
          </div>

          {/* Text input inside details — secondary */}
          <details>
            <summary style={{
              color: 'var(--muted)', fontSize: '0.82rem', cursor: 'pointer',
              userSelect: 'none', marginBottom: 8
            }}>
              Ya text mein likho (secondary)
            </summary>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input
                ref={interruptInputRef}
                type="text"
                value={interruptInput}
                onChange={e => setInterruptInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleInterruptSubmit() }}
                placeholder="Apna sawaal yahan likho..."
                aria-label="Sawaal text mein likho"
                style={{
                  flex: 1,
                  background: 'var(--card)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  color: 'var(--text)',
                  padding: '10px 14px',
                  fontSize: '0.95rem'
                }}
              />
              <button
                className="btn-primary"
                onClick={handleInterruptSubmit}
                disabled={!interruptInput.trim() || isAnswering}
                aria-label="Sawaal bhejo"
                style={{ padding: '10px 18px', fontSize: '0.9rem' }}
              >
                Bhejo
              </button>
            </div>
          </details>
        </div>
      )}
    </div>
  )
}
