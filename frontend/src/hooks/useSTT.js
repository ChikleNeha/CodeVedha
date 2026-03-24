import { useState, useRef, useCallback } from 'react'

export function useSTT() {
  const [transcript, setTranscript] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [isSupported] = useState(() => typeof navigator !== 'undefined' && !!navigator.mediaDevices)

  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)

  const startListening = useCallback(async (onFinalResult) => {
    if (!isSupported || isListening) return

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/ogg'

      const recorder = new MediaRecorder(stream, { mimeType })
      recorderRef.current = recorder

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data)
        }
      }

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mimeType })
        chunksRef.current = []

        if (blob.size < 1000) {
          setIsListening(false)
          return
        }

        try {
          const formData = new FormData()
          formData.append('audio', blob, 'recording.webm')

          const res = await fetch('/api/stt', {
            method: 'POST',
            body: formData
          })

          if (res.ok) {
            const data = await res.json()
            const text = data.transcript || ''
            setTranscript(text)
            if (onFinalResult && text.trim()) {
              onFinalResult(text.trim())
            }
          }
        } catch (err) {
          console.error('STT error:', err)
        }

        setIsListening(false)

        // Stop all tracks
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop())
          streamRef.current = null
        }
      }

      recorder.start(100) // timesliced chunks every 100ms
      setIsListening(true)
      setTranscript('')

    } catch (err) {
      console.error('Mic error:', err)
      setIsListening(false)
    }
  }, [isSupported, isListening])

  const stopListening = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }, [])

  return {
    transcript,
    isListening,
    isSupported,
    startListening,
    stopListening
  }
}
