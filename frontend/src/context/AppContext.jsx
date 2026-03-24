import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { useTTS } from '../hooks/useTTS'
import { useSTT } from '../hooks/useSTT'
import { chat } from '../utils/api'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [username, setUsername] = useState(() => localStorage.getItem('ac_username') || '')
  const [sessionId] = useState(() => {
    let id = localStorage.getItem('ac_session_id')
    if (!id) {
      id = uuidv4()
      localStorage.setItem('ac_session_id', id)
    }
    return id
  })
  const [currentModule, setCurrentModule] = useState(1)
  const [difficultyLevel, setDifficultyLevel] = useState('beginner')
  const [lessonState, setLessonState] = useState('idle')
  const [isHighContrast, setIsHighContrast] = useState(() => {
    return localStorage.getItem('ac_high_contrast') === 'true'
  })
  const [fontSize, setFontSize] = useState(() => {
    return parseInt(localStorage.getItem('ac_font_size') || '1')
  })

  const lastSpokenRef = useRef('')
  const tts = useTTS()
  const stt = useSTT()

  // Apply high contrast to document
  useEffect(() => {
    if (isHighContrast) {
      document.documentElement.classList.add('high-contrast')
    } else {
      document.documentElement.classList.remove('high-contrast')
    }
  }, [isHighContrast])

  // Apply font scale
  useEffect(() => {
    const scales = [0.9, 1, 1.2, 1.4]
    document.documentElement.style.setProperty('--font-scale', scales[fontSize] || 1)
  }, [fontSize])

  const saveUsername = useCallback((name) => {
    setUsername(name)
    localStorage.setItem('ac_username', name)
  }, [])

  const speakAndStore = useCallback(async (text) => {
    if (!text) return
    lastSpokenRef.current = text
    await tts.speak(text)
  }, [tts])

  const replayLast = useCallback(() => {
    if (lastSpokenRef.current) {
      tts.speak(lastSpokenRef.current)
    }
  }, [tts])

  const toggleHighContrast = useCallback(() => {
    setIsHighContrast(prev => {
      const next = !prev
      localStorage.setItem('ac_high_contrast', String(next))
      return next
    })
  }, [])

  const changeFontSize = useCallback((size) => {
    const clamped = Math.max(0, Math.min(3, size))
    setFontSize(clamped)
    localStorage.setItem('ac_font_size', String(clamped))
  }, [])

  const value = {
    username,
    sessionId,
    saveUsername,
    currentModule,
    setCurrentModule,
    difficultyLevel,
    setDifficultyLevel,
    lessonState,
    setLessonState,
    isHighContrast,
    toggleHighContrast,
    fontSize,
    changeFontSize,
    tts,
    stt,
    speakAndStore,
    replayLast
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
