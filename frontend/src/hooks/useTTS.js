import { useRef, useCallback } from 'react'

// Module-level state — shared across all hook instances
let _isSpeakingNow = false
let _audioUnlocked = false
let _currentAudio = null
let _cancelledRef = { current: false }

// Silent WAV for audio unlock (shortest valid WAV)
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAA' +
  'EAAQAAwF0AAIC7AAACABAAZGF0YQAAAAA='

export function isSpeaking() {
  return _isSpeakingNow
}

export async function waitUntilDone(maxMs = 60000) {
  const start = Date.now()
  while (_isSpeakingNow && Date.now() - start < maxMs) {
    await new Promise(r => setTimeout(r, 100))
  }
}

export function unlockAudio() {
  if (_audioUnlocked) return
  try {
    const audio = new Audio(SILENT_WAV)
    audio.volume = 0.001
    const p = audio.play()
    if (p && p.catch) p.catch(() => {})
    _audioUnlocked = true
  } catch (e) {
    // ignore
  }
}

// Auto-unlock on user gesture
if (typeof window !== 'undefined') {
  const unlock = () => {
    unlockAudio()
    window.removeEventListener('click', unlock)
    window.removeEventListener('keydown', unlock)
    window.removeEventListener('touchstart', unlock)
  }
  window.addEventListener('click', unlock)
  window.addEventListener('keydown', unlock)
  window.addEventListener('touchstart', unlock)
}

function splitIntoChunks(text, maxLen = 800) {
  const chunks = []
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [text]
  let current = ''
  for (const sentence of sentences) {
    if ((current + sentence).length > maxLen && current) {
      chunks.push(current.trim())
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks.length > 0 ? chunks : [text]
}

async function playChunk(text) {
  return new Promise((resolve) => {
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: 'nova' })
    })
      .then(res => {
        if (!res.ok) throw new Error('TTS failed')
        return res.blob()
      })
      .then(blob => {
        const url = URL.createObjectURL(blob)
        const audio = new Audio()
        _currentAudio = audio
        audio.src = url
        audio.onended = () => {
          URL.revokeObjectURL(url)
          resolve()
        }
        audio.onerror = () => {
          URL.revokeObjectURL(url)
          resolve()
        }
        const playPromise = audio.play()
        if (playPromise && playPromise.catch) {
          playPromise.catch(() => resolve())
        }
      })
      .catch(() => resolve())
  })
}

export function useTTS() {
  const cancelRef = useRef(false)

  const speak = useCallback(async (text) => {
    if (!text || !text.trim()) return

    // Stop current
    stop()

    cancelRef.current = false
    _cancelledRef = cancelRef
    _isSpeakingNow = true

    const chunks = splitIntoChunks(text, 800)

    for (const chunk of chunks) {
      if (cancelRef.current) break
      await playChunk(chunk)
      if (cancelRef.current) break
    }

    _isSpeakingNow = false
  }, [])

  const stop = useCallback(() => {
    cancelRef.current = true
    _isSpeakingNow = false
    if (_currentAudio) {
      try {
        _currentAudio.pause()
        _currentAudio.load()
      } catch (e) {}
      _currentAudio = null
    }
  }, [])

  return { speak, stop, isSpeaking: () => _isSpeakingNow }
}

// Global stop function
export function stopAllAudio() {
  _isSpeakingNow = false
  if (_cancelledRef) _cancelledRef.current = true
  if (_currentAudio) {
    try {
      _currentAudio.pause()
      _currentAudio.load()
    } catch (e) {}
    _currentAudio = null
  }
}
