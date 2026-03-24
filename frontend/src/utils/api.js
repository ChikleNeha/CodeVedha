import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export const createUser = (username, session_id) =>
  api.post('/users', { username, session_id }).then(r => r.data)

export const getUser = (username) =>
  api.get(`/users/${username}`).then(r => r.data)

export const getProgress = (session_id) =>
  api.get(`/progress/${session_id}`).then(r => r.data)

export const updateProgress = (data) =>
  api.post('/progress', data).then(r => r.data)

export const getLesson = (session_id, module_id, difficulty = 'beginner') =>
  api.post('/lesson', { session_id, module_id, difficulty }).then(r => r.data)

export const prewarmLessons = () =>
  api.post('/lesson/prewarm').then(r => r.data)

export function streamLesson(session_id, module_id, difficulty, { onStatus, onChunk, onDone, onError }) {
  const ctrl = new AbortController()

  fetch('/api/lesson/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id, module_id, difficulty }),
    signal: ctrl.signal
  })
    .then(async (res) => {
      if (!res.ok) throw new Error('Stream failed')
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const raw = line.slice(6).trim()
          if (!raw) continue
          try {
            const event = JSON.parse(raw)
            if (event.type === 'status' && onStatus) onStatus(event.content)
            if (event.type === 'chunk' && onChunk) onChunk(event.content)
            if (event.type === 'done' && onDone) onDone(event)
            if (event.type === 'error' && onError) onError(event.content)
          } catch (e) {}
        }
      }
    })
    .catch((err) => {
      if (err.name !== 'AbortError' && onError) onError(err.message)
    })

  return () => ctrl.abort()
}

export const chat = (session_id, module_id, message, difficulty, lesson_context) =>
  api.post('/tutor', { session_id, module_id, message, difficulty, lesson_context }).then(r => r.data)

export const getQuiz = (session_id, module_id, difficulty = 'beginner') =>
  api.post('/quiz', { session_id, module_id, difficulty }).then(r => r.data)

export const submitQuizResult = (data) =>
  api.post('/quiz/result', data).then(r => r.data)

export const tts = (text, voice = 'nova') =>
  api.post('/tts', { text, voice }, { responseType: 'blob' }).then(r => r.data)

export const runCode = async (code) => {
  // Placeholder — code execution via Pyodide or similar
  return { output: '# Code execution coming in Phase 2', error: null }
}
