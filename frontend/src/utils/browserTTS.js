let _voices = []
let _voicesLoaded = false

async function loadVoices() {
  if (_voicesLoaded) return _voices
  return new Promise((resolve) => {
    const voices = window.speechSynthesis.getVoices()
    if (voices.length > 0) {
      _voices = voices
      _voicesLoaded = true
      resolve(voices)
    } else {
      window.speechSynthesis.onvoiceschanged = () => {
        _voices = window.speechSynthesis.getVoices()
        _voicesLoaded = true
        resolve(_voices)
      }
      // Timeout fallback
      setTimeout(() => {
        _voices = window.speechSynthesis.getVoices()
        _voicesLoaded = true
        resolve(_voices)
      }, 1000)
    }
  })
}

function pickVoice(voices) {
  // Priority: hi-IN → en-IN → any Hindi → any Indian English → default
  const hiIN = voices.find(v => v.lang === 'hi-IN')
  if (hiIN) return hiIN

  const enIN = voices.find(v => v.lang === 'en-IN')
  if (enIN) return enIN

  const hindi = voices.find(v => v.lang && v.lang.startsWith('hi'))
  if (hindi) return hindi

  const indian = voices.find(v => v.name && v.name.toLowerCase().includes('india'))
  if (indian) return indian

  return null // use browser default
}

export async function browserSpeak(text, onDone, rate = 1.0) {
  if (!window.speechSynthesis) {
    if (onDone) onDone()
    return
  }

  window.speechSynthesis.cancel()

  const voices = await loadVoices()
  const voice = pickVoice(voices)

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.rate = rate
  utterance.pitch = 1.0
  utterance.volume = 0.9
  if (voice) utterance.voice = voice

  utterance.onend = () => { if (onDone) onDone() }
  utterance.onerror = () => { if (onDone) onDone() }

  window.speechSynthesis.speak(utterance)
}

export function browserStop() {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel()
  }
}
