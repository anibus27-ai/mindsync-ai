import { useEffect, useMemo, useRef, useState } from 'react'
import { Logo } from './components/Logo'
import { KNOWLEDGE } from './data/knowledge'
import { PRESETS } from './data/presets'
import { answerQuestion } from './lib/assistant'
import { bootstrapState, planFromState } from './lib/bootstrap'
import { downloadIcs } from './lib/ics'
import { parseRegimen, regroupItem } from './lib/parser'
import { enableNotifications, notifyDue } from './lib/reminders'
import { EMPTY_STATE, saveState } from './lib/storage'
import { compareTimes, formatDisplayTime, nowMinutes, todayKey, toMinutes, uid } from './lib/time'
import type { ChatMessage, ParsedPlan, PersistedState, ScheduleItem, TimeSlot, ViewId } from './types'

const SLOTS: TimeSlot[] = ['Morning', 'Midday', 'Afternoon', 'Evening']
const EMPTY_TAKEN: string[] = []
const QUICK_ASKS = [
  'Explain my stack',
  'Are there any timing conflicts in my current stack?',
  'When should I take magnesium glycinate?',
  'What does Lion’s Mane do?',
  'L-Theanine with coffee?',
]

function emptyDraft(): ScheduleItem {
  return {
    id: uid('dose'),
    supplementId: null,
    name: '',
    dose: '',
    time: '08:00',
    slot: 'Morning',
    foodGuidance: 'Follow the product label.',
    rationale: 'Added manually.',
    safetyNotes: ['Confirm the label and any personal medical guidance.'],
    custom: true,
  }
}

function persistPlan(prev: PersistedState, plan: ParsedPlan): PersistedState {
  return {
    ...prev,
    sourceText: plan.sourceText,
    routine: plan.routine,
    items: plan.items,
    callouts: plan.callouts,
    savedAt: new Date().toISOString(),
  }
}

export default function App() {
  const [view, setView] = useState<ViewId>('home')
  const [state, setState] = useState<PersistedState>(() => bootstrapState())
  const [draftText, setDraftText] = useState(state.sourceText)
  const [plan, setPlan] = useState<ParsedPlan | null>(() => planFromState(state))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const resultsRef = useRef<HTMLElement | null>(null)
  const chatRef = useRef<HTMLDivElement | null>(null)
  const today = todayKey()
  const taken = state.takenByDate[today] ?? EMPTY_TAKEN

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [view])

  useEffect(() => {
    saveState(state)
  }, [state])

  useEffect(() => {
    if (!state.remindersEnabled || !state.items.length) return
    const tick = () => {
      notifyDue(state.items, state.takenByDate[todayKey()] ?? [], (item) => {
        setBanner(`${item.name} ${item.dose} is due now.`)
      })
    }
    tick()
    const id = window.setInterval(tick, 20000)
    return () => window.clearInterval(id)
  }, [state.remindersEnabled, state.items, state.takenByDate])

  const grouped = useMemo(() => {
    const source = plan?.items ?? []
    return SLOTS.map((slot) => ({ slot, items: source.filter((item) => item.slot === slot).sort((a, b) => compareTimes(a.time, b.time)) })).filter(
      (group) => group.items.length,
    )
  }, [plan])

  const savedGrouped = useMemo(() => {
    return SLOTS.map((slot) => ({
      slot,
      items: state.items.filter((item) => item.slot === slot).sort((a, b) => compareTimes(a.time, b.time)),
    })).filter((group) => group.items.length)
  }, [state.items])

  const nextDose = useMemo(() => {
    const pending = state.items.filter((item) => !taken.includes(item.id)).sort((a, b) => compareTimes(a.time, b.time))
    const upcoming = pending.find((item) => toMinutes(item.time) >= nowMinutes())
    return upcoming ?? pending[0] ?? null
  }, [state.items, taken])

  const completion = state.items.length ? Math.round((taken.filter((id) => state.items.some((item) => item.id === id)).length / state.items.length) * 100) : 0
  const activePreset = PRESETS.find((preset) => preset.text === draftText)?.id ?? null

  function applyPlan(parsed: ParsedPlan, announce?: string) {
    setDraftText(parsed.sourceText)
    setPlan(parsed.items.length ? parsed : null)
    setState((prev) => persistPlan(prev, parsed))
    setEditingId(null)
    if (announce) setBanner(announce)
  }

  function generate(text = draftText) {
    const parsed = parseRegimen(text)
    applyPlan(parsed)
    setView('schedule')
  }

  function savePlan() {
    if (!plan?.items.length) return
    setState((prev) => persistPlan(prev, plan))
    setBanner('Daily schedule saved on this device.')
    setView('today')
  }

  function clearWorkspace() {
    setDraftText('')
    setPlan(null)
    setEditingId(null)
    setMessages([])
    setState({ ...EMPTY_STATE })
    setBanner('Workspace cleared. Choose a preset or paste your own routine.')
    setView('schedule')
  }

  function updatePlanItem(id: string, patch: Partial<ScheduleItem>) {
    setPlan((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item
          const next = { ...item, ...patch }
          return patch.time ? regroupItem(next, patch.time) : next
        }),
      }
    })
  }

  function removePlanItem(id: string) {
    setPlan((prev) => (prev ? { ...prev, items: prev.items.filter((item) => item.id !== id) } : prev))
  }

  function addPlanItem() {
    const item = emptyDraft()
    setPlan((prev) =>
      prev
        ? { ...prev, items: [...prev.items, item] }
        : { routine: parseRegimen(draftText || 'wake 7am bed 10:30pm').routine, items: [item], callouts: [], sourceText: draftText },
    )
    setEditingId(item.id)
  }

  function toggleTaken(id: string) {
    setState((prev) => {
      const current = prev.takenByDate[today] ?? []
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      return { ...prev, takenByDate: { ...prev.takenByDate, [today]: next } }
    })
  }

  async function toggleReminders() {
    if (state.remindersEnabled) {
      setState((prev) => ({ ...prev, remindersEnabled: false }))
      return
    }
    const permission = await enableNotifications()
    setState((prev) => ({ ...prev, remindersEnabled: true }))
    if (permission === 'granted') setBanner('Browser reminders are on. MindSync will also show an in-app banner if a notice is blocked.')
    else setBanner('Reminders are on. This browser will use in-app banners if notifications are unavailable.')
  }

  function ask(text: string) {
    const trimmed = text.trim()
    if (!trimmed) return
    const cards = answerQuestion(trimmed, state.items, state.callouts)
    setMessages((prev) => [
      ...prev,
      { id: uid('msg'), role: 'user', text: trimmed },
      { id: uid('msg'), role: 'assistant', text: cards[0]?.title ?? 'MindSync notes', cards },
    ])
    setQuestion('')
    window.setTimeout(() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
  }

  return (
    <div className={`app-shell ${view === 'home' ? 'home-view' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand brand-button" onClick={() => setView('home')} aria-label="MindSync AI home">
            <Logo />
            <div>
              <h1>MindSync AI</h1>
              <p>Daily intake, timed to your workday</p>
            </div>
          </button>
          <nav className="desktop-nav" aria-label="Primary">
            <NavButtons view={view} onChange={setView} />
          </nav>
        </div>
      </header>

      {banner && (
        <div className="banner" role="status">
          {banner}{' '}
          <button className="ghost" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {view === 'home' && (
        <main className="page home-page">
          <section className="home-hero">
            <div className="home-visual">
              <img
                src="/og.jpg"
                alt="MindSync AI with a glowing teal neural brain, gold wordmark, and a Sunrise to Night dose timeline"
              />
            </div>
            <p className="home-tagline">Turn your supplement and nootropic routine into a timed daily plan for focus, clarity, and a steadier workday.</p>
            <div className="home-actions">
              <button className="primary home-primary" onClick={() => setView('schedule')}>
                Build Your Schedule
              </button>
              <button className="home-secondary" onClick={() => setView('today')}>
                Open Today&apos;s Checklist
              </button>
              <button className="home-tertiary" onClick={() => setView('ask')}>
                Ask About Your Stack
              </button>
            </div>
          </section>

          <section className="home-cards" aria-label="MindSync tools">
            <button className="home-card" onClick={() => setView('schedule')}>
              <span>Schedule</span>
              <strong>Timed daily plan</strong>
              <p>Parse your routine into morning, midday, afternoon, and evening doses.</p>
            </button>
            <button className="home-card" onClick={() => setView('today')}>
              <span>Today</span>
              <strong>Intake checklist</strong>
              <p>Mark doses taken, track progress, and keep reminders on this device.</p>
            </button>
            <button className="home-card" onClick={() => setView('ask')}>
              <span>Ask</span>
              <strong>Stack assistant</strong>
              <p>Review evidence, timing, food pairing, and safety notes for your stack.</p>
            </button>
          </section>
          <p className="disclaimer">Educational planning aid only. MindSync AI does not provide medical advice, diagnosis, or treatment.</p>
        </main>
      )}

      {view === 'schedule' && (
        <main className="page">
          <section className="hero-band">
            <div>
              <div className="kicker">Personalized intake scheduler</div>
              <h2>A timed daily plan, ready the moment you arrive.</h2>
              <p>Executive Focus Stack is loaded for a first visit. Switch presets, edit any dose, or paste your own routine.</p>
            </div>
            <div className="kpi-strip" aria-label="Schedule summary">
              <div>
                <span>Doses</span>
                <strong>{plan?.items.length ?? 0}</strong>
              </div>
              <div>
                <span>Wake</span>
                <strong>{plan ? formatDisplayTime(plan.routine.wake) : '—'}</strong>
              </div>
              <div>
                <span>Bed</span>
                <strong>{plan ? formatDisplayTime(plan.routine.bed) : '—'}</strong>
              </div>
              <div>
                <span>Callouts</span>
                <strong>{plan?.callouts.length ?? 0}</strong>
              </div>
            </div>
          </section>

          <div className="workspace">
            <section className="hero builder">
              <div className="kicker">Routine and stack builder</div>
              <h2>Build from a preset or plain language.</h2>
              <p>One click loads a complete stack. Clear the workspace when you want to start from a blank routine.</p>
              <div className="preset-row">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    className={`preset ${activePreset === preset.id ? 'active' : ''}`}
                    onClick={() => generate(preset.text)}
                  >
                    <strong>{preset.label}</strong>
                    <span>{preset.blurb}</span>
                  </button>
                ))}
              </div>
              <label className="muted" htmlFor="regimen">
                Your routine and stack
              </label>
              <textarea
                id="regimen"
                value={draftText}
                onChange={(event) => setDraftText(event.target.value)}
                placeholder="Example: I wake at 6:30am, coffee at 7, breakfast at 7:30, lunch at 12:30, dinner at 7pm, bed at 10:30pm. I take 200mg L-Theanine, 5g creatine, and magnesium glycinate before bed."
              />
              <div className="action-row">
                <button className="primary" onClick={() => generate()} disabled={!draftText.trim()}>
                  Build schedule
                </button>
                <button className="ghost" onClick={addPlanItem}>
                  Add item
                </button>
                <button className="ghost" onClick={clearWorkspace}>
                  Clear
                </button>
              </div>
            </section>

            <section ref={resultsRef} className="results plan-column">
              {plan ? (
                <>
                  <div className="panel plan-summary">
                    <div className="kicker">Timed daily plan</div>
                    <h2>Today’s schedule</h2>
                    <div className="routine-pills">
                      <span>Wake {formatDisplayTime(plan.routine.wake)}</span>
                      <span>Coffee {formatDisplayTime(plan.routine.coffee)}</span>
                      <span>Breakfast {formatDisplayTime(plan.routine.breakfast)}</span>
                      <span>Lunch {formatDisplayTime(plan.routine.lunch)}</span>
                      <span>Dinner {formatDisplayTime(plan.routine.dinner)}</span>
                      <span>Bed {formatDisplayTime(plan.routine.bed)}</span>
                    </div>
                    {plan.callouts.map((note) => (
                      <div className="callout" key={note}>
                        {note}
                      </div>
                    ))}
                  </div>

                  {grouped.map((group) => (
                    <div className="slot" key={group.slot}>
                      <div className="slot-head">
                        <h3>{group.slot}</h3>
                        <span>
                          {group.items.length} item{group.items.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      {group.items.map((item) => (
                        <article className="dose-card" key={item.id}>
                          <div className="dose-top">
                            <div>
                              <h4>
                                {item.name || 'Untitled item'} · {item.dose || 'Dose not set'}
                              </h4>
                              <p className="meta">{item.foodGuidance}</p>
                            </div>
                            <span className="time-pill">{formatDisplayTime(item.time)}</span>
                          </div>
                          <p className="meta">{item.rationale}</p>
                          {item.safetyNotes[0] && <p className="safety">{item.safetyNotes[0]}</p>}
                          {editingId === item.id ? (
                            <div className="edit-grid">
                              <label>
                                Name
                                <input value={item.name} onChange={(event) => updatePlanItem(item.id, { name: event.target.value })} placeholder="Name" />
                              </label>
                              <label>
                                Dose
                                <input value={item.dose} onChange={(event) => updatePlanItem(item.id, { dose: event.target.value })} placeholder="Dose" />
                              </label>
                              <label>
                                Time
                                <input type="time" value={item.time} onChange={(event) => updatePlanItem(item.id, { time: event.target.value })} />
                              </label>
                              <label>
                                Library item
                                <select
                                  value={item.supplementId ?? ''}
                                  onChange={(event) => {
                                    const info = KNOWLEDGE.find((entry) => entry.id === event.target.value)
                                    if (!info) {
                                      updatePlanItem(item.id, { supplementId: null, custom: true })
                                      return
                                    }
                                    updatePlanItem(item.id, {
                                      supplementId: info.id,
                                      name: info.name,
                                      dose: item.dose || info.typicalDose,
                                      foodGuidance: info.foodPairing,
                                      safetyNotes: info.safety,
                                      custom: false,
                                    })
                                  }}
                                >
                                  <option value="">Custom item</option>
                                  {KNOWLEDGE.map((info) => (
                                    <option key={info.id} value={info.id}>
                                      {info.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <button className="ghost" onClick={() => setEditingId(null)}>
                                Done editing
                              </button>
                            </div>
                          ) : (
                            <div className="action-row" style={{ marginTop: 10 }}>
                              <button className="ghost" onClick={() => setEditingId(item.id)}>
                                Edit
                              </button>
                              <button className="ghost" onClick={() => removePlanItem(item.id)}>
                                Remove
                              </button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  ))}

                  <div className="action-row plan-actions">
                    <button className="primary" onClick={savePlan} disabled={!plan.items.length}>
                      Save to Daily Schedule
                    </button>
                  </div>
                </>
              ) : (
                <section className="empty">
                  <div className="kicker">Timed daily plan</div>
                  <h2>No schedule yet</h2>
                  <p>Choose a preset or paste a routine, then build the day. The Executive Focus Stack is one click away.</p>
                  <button className="primary" onClick={() => generate(PRESETS[0].text)}>
                    Load Executive Focus Stack
                  </button>
                </section>
              )}
            </section>
          </div>
          <p className="disclaimer">Educational planning aid only. MindSync AI does not provide medical advice, diagnosis, or treatment.</p>
        </main>
      )}

      {view === 'today' && (
        <main className="page">
          <div className="workspace today-workspace">
            <section className="hero">
              <div className="kicker">Daily intake checklist</div>
              <h2>Today’s intake checklist</h2>
              <p>One-click confirmation, a live progress ring, and reminders that stay on this device.</p>
              {state.items.length ? (
                <div className="progress-wrap" style={{ marginTop: 12 }}>
                  <ProgressRing value={completion} />
                  <div>
                    <strong>
                      {taken.filter((id) => state.items.some((item) => item.id === id)).length} of {state.items.length} taken
                    </strong>
                    <div className="bar" style={{ margin: '8px 0' }}>
                      <span style={{ width: `${completion}%` }} />
                    </div>
                    <p className="muted" style={{ margin: 0 }}>
                      {completion === 100 ? 'Daily stack complete. Nice consistency.' : nextDose ? `Next up: ${nextDose.name} at ${formatDisplayTime(nextDose.time)}` : 'All set for today.'}
                    </p>
                  </div>
                </div>
              ) : null}
              <div className="action-row" style={{ marginTop: 14 }}>
                <button className="primary" onClick={toggleReminders} disabled={!state.items.length}>
                  {state.remindersEnabled ? 'Reminders on' : 'Enable reminders'}
                </button>
                <button className="ghost" onClick={() => downloadIcs(state.items)} disabled={!state.items.length}>
                  Export .ics calendar
                </button>
              </div>
            </section>

            <section className="plan-column">
              {!state.items.length ? (
                <section className="empty">
                  <h2>No schedule saved yet</h2>
                  <p>Load a preset or build a plan, then the checklist appears here.</p>
                  <button className="primary" onClick={() => generate(PRESETS[0].text)}>
                    Load Executive Focus Stack
                  </button>
                </section>
              ) : (
                savedGrouped.map((group) => (
                  <div className="slot" key={group.slot}>
                    <div className="slot-head">
                      <h3>{group.slot}</h3>
                      <span>
                        {group.items.length} dose{group.items.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {group.items.map((item) => {
                      const done = taken.includes(item.id)
                      return (
                        <article className={`dose-card ${nextDose?.id === item.id ? 'next' : ''} ${done ? 'done' : ''}`} key={item.id}>
                          <div className="dose-top">
                            <div>
                              <h4>
                                {item.name} · {item.dose}
                              </h4>
                              <p className="meta">{item.foodGuidance}</p>
                            </div>
                            <span className="time-pill">{formatDisplayTime(item.time)}</span>
                          </div>
                          <div className="action-row" style={{ marginTop: 10 }}>
                            <button className={`taken ${done ? 'undo' : ''}`} onClick={() => toggleTaken(item.id)}>
                              {done ? 'Undo' : 'Mark Taken'}
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                ))
              )}
              {state.items.length > 0 && completion === 100 && (
                <section className="panel">
                  <h2>Daily completion summary</h2>
                  <p>Every scheduled dose is marked taken for {today}. The checklist resets tomorrow, and your schedule stays saved on this device.</p>
                </section>
              )}
            </section>
          </div>
          <p className="disclaimer">Reminders use this browser only. Export the calendar file if you want alerts in your phone’s calendar app.</p>
        </main>
      )}

      {view === 'ask' && (
        <main className="page">
          <div className="workspace ask-workspace">
            <section className="hero">
              <div className="kicker">Evidence-based assistant</div>
              <h2>Ask about a compound or your saved stack.</h2>
              <p>Answers include evidence level, typical dose, timing, food pairing, benefits, and safety notes.</p>
              <div className="chip-row" style={{ marginTop: 12 }}>
                {QUICK_ASKS.map((prompt) => (
                  <button key={prompt} className="chip" onClick={() => ask(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
              <form
                className="ask-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  ask(question)
                }}
              >
                <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about a supplement or your stack" />
                <button className="primary" type="submit">
                  Ask
                </button>
              </form>
              {state.items.length ? (
                <div className="stack-mini">
                  <div className="kicker">Current stack</div>
                  {state.items.map((item) => (
                    <p key={item.id}>
                      {formatDisplayTime(item.time)} · {item.name} {item.dose}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="muted">Load a schedule to ask stack-aware questions.</p>
              )}
            </section>

            <div className="chat-log" ref={chatRef}>
              {messages.length === 0 ? (
                <section className="empty">
                  <h2>Ready when you are</h2>
                  <p>Try “Explain my stack” or “Are there any timing conflicts in my current stack?” The assistant already knows the loaded plan.</p>
                  <button className="primary" onClick={() => ask('Explain my stack')}>
                    Explain my stack
                  </button>
                </section>
              ) : (
                messages.map((message) => (
                  <div key={message.id} className={`bubble ${message.role}`}>
                    {message.role === 'user' ? (
                      message.text
                    ) : (
                      <>
                        {message.cards?.map((card) => (
                          <article className="chat-card" key={card.title + card.body.slice(0, 12)}>
                            <div className="dose-top">
                              <h4 style={{ margin: 0 }}>{card.title}</h4>
                              {card.evidence && <span className={`badge ${card.evidence}`}>{card.evidence}</span>}
                            </div>
                            <p className="meta" style={{ whiteSpace: 'pre-wrap' }}>
                              {card.body}
                            </p>
                            {card.typicalDose && <p className="meta">Typical range: {card.typicalDose}</p>}
                            {card.timing && <p className="meta">Timing: {card.timing}</p>}
                            {card.foodPairing && <p className="meta">Food: {card.foodPairing}</p>}
                            {card.benefits && <p className="meta">Benefits: {card.benefits.join(' · ')}</p>}
                            {card.safety && <p className="safety">{card.safety.join(' ')}</p>}
                          </article>
                        ))}
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
          <p className="disclaimer">Educational information only, not medical advice. Check with a qualified clinician before changing a regimen.</p>
        </main>
      )}

      <nav className="bottom-nav" aria-label="Primary">
        <NavButtons view={view} onChange={setView} />
      </nav>
    </div>
  )
}

function NavButtons({ view, onChange }: { view: ViewId; onChange: (view: ViewId) => void }) {
  const items: Array<[ViewId, string]> = [
    ['home', 'Home'],
    ['schedule', 'Schedule'],
    ['today', 'Today'],
    ['ask', 'Ask'],
  ]
  return (
    <>
      {items.map(([id, label]) => (
        <button key={id} className={`nav-btn ${view === id ? 'active' : ''}`} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </>
  )
}

function ProgressRing({ value }: { value: number }) {
  const radius = 34
  const circ = 2 * Math.PI * radius
  const offset = circ - (value / 100) * circ
  return (
    <svg className="ring" viewBox="0 0 92 92" aria-hidden="true">
      <circle cx="46" cy="46" r={radius} stroke="#e6e0d2" strokeWidth="8" fill="none" />
      <circle
        cx="46"
        cy="46"
        r={radius}
        stroke="#0D9488"
        strokeWidth="8"
        fill="none"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 46 46)"
      />
      <text x="46" y="51" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0B1F3A">
        {value}%
      </text>
    </svg>
  )
}
