import { useApp } from '../context/AppContext'
import { MODULES } from '../data/curriculum.js'

function StatusIcon({ status }) {
  if (status === 'completed') return <span aria-hidden="true" style={{ color: '#4ade80' }}>✓</span>
  if (status === 'in_progress') return <span aria-hidden="true" style={{ color: 'var(--accent)' }}>◑</span>
  return <span aria-hidden="true" style={{ color: 'var(--muted)' }}>○</span>
}

export default function ModuleSidebar({ progress = [], onModuleSelect }) {
  const { currentModule, setCurrentModule, tts } = useApp()

  const getStatus = (moduleId) => {
    const p = progress.find(p => p.module_id === moduleId)
    return p?.status || 'not_started'
  }

  const completedCount = progress.filter(p => p.status === 'completed').length

  const handleSelect = (mod) => {
    setCurrentModule(mod.id)
    tts.speak(`${mod.icon} ${mod.title}`)
    if (onModuleSelect) onModuleSelect(mod.id)
  }

  return (
    <nav
      aria-label="Python modules — keyboard se navigate karo"
      style={{
        width: 260,
        flexShrink: 0,
        background: 'var(--surface)',
        borderRight: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'auto'
      }}
    >
      {/* Header */}
      <div style={{ padding: '20px 16px 12px', borderBottom: '1px solid var(--border)' }}>
        <h2
          style={{
            fontFamily: 'Syne, sans-serif',
            fontWeight: 700,
            fontSize: '1rem',
            color: 'var(--text)',
            margin: 0
          }}
        >
          Modules
        </h2>

        {/* Progress bar */}
        <div
          role="progressbar"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={5}
          aria-label={`${completedCount} of 5 modules complete`}
          style={{ marginTop: 10 }}
        >
          <div style={{
            height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden'
          }}>
            <div style={{
              height: '100%',
              width: `${(completedCount / 5) * 100}%`,
              background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
              borderRadius: 3,
              transition: 'width 0.4s ease'
            }} />
          </div>
          <p style={{ color: 'var(--muted)', fontSize: '0.78rem', marginTop: 4 }}>
            {completedCount}/5 complete
          </p>
        </div>
      </div>

      {/* Module list */}
      <ul
        role="listbox"
        aria-label="Select a module"
        style={{ listStyle: 'none', margin: 0, padding: '8px 0', flex: 1 }}
      >
        {MODULES.map((mod) => {
          const status = getStatus(mod.id)
          const isActive = currentModule === mod.id
          const statusLabel = status === 'completed' ? 'completed' : status === 'in_progress' ? 'in progress' : 'not started'

          return (
            <li key={mod.id} role="option" aria-selected={isActive}>
              <button
                onClick={() => handleSelect(mod)}
                aria-label={`Module ${mod.id}: ${mod.title}. ${statusLabel}. ${mod.estimatedMinutes} minutes estimated.`}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  background: isActive
                    ? 'linear-gradient(135deg, rgba(168,85,247,0.15), rgba(236,72,153,0.1))'
                    : 'transparent',
                  border: 'none',
                  borderLeft: isActive ? '3px solid var(--accent)' : '3px solid transparent',
                  padding: '12px 16px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  transition: 'background 0.2s',
                  minHeight: 44
                }}
                onMouseEnter={e => {
                  if (!isActive) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'
                }}
                onMouseLeave={e => {
                  if (!isActive) e.currentTarget.style.background = 'transparent'
                }}
              >
                <span style={{ fontSize: '1.2rem', flexShrink: 0, marginTop: 1 }} aria-hidden="true">
                  {mod.icon}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4
                  }}>
                    <span style={{
                      color: isActive ? 'var(--accent)' : 'var(--text)',
                      fontWeight: isActive ? 600 : 400,
                      fontSize: '0.88rem',
                      fontFamily: 'DM Sans, sans-serif'
                    }}>
                      {mod.title}
                    </span>
                    <StatusIcon status={status} />
                  </div>
                  <span style={{ color: 'var(--muted)', fontSize: '0.75rem', display: 'block', marginTop: 2 }}>
                    ~{mod.estimatedMinutes} min
                  </span>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      {/* Shortcut hint */}
      <div style={{
        padding: '12px 16px',
        borderTop: '1px solid var(--border)',
        color: 'var(--muted)',
        fontSize: '0.75rem',
        lineHeight: 1.6
      }}>
        <p><kbd style={{ background: 'var(--border)', padding: '1px 5px', borderRadius: 3 }}>J</kbd> / <kbd style={{ background: 'var(--border)', padding: '1px 5px', borderRadius: 3 }}>F</kbd> sawaal poochho</p>
        <p><kbd style={{ background: 'var(--border)', padding: '1px 5px', borderRadius: 3 }}>H</kbd> help</p>
      </div>
    </nav>
  )
}
