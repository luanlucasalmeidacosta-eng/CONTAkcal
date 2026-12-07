import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { MealWithId } from '@/lib/firestore/meals'
import {
  MACRO_LABELS,
  breakdownByMeal,
  formatAmount,
  type GoalExplanation,
  type MacroKey,
} from '@/lib/nutrition/macroDetail'

interface MacroDetailSheetProps {
  macro: MacroKey | null
  onClose: () => void
  /** Refeições de hoje. */
  meals: MealWithId[]
  /** Consumo de hoje do indicador aberto. */
  consumed: number
  /** Explicação da meta de hoje do indicador aberto. */
  explanation: GoalExplanation | null
}

function timeLabel(date: Date | null): string {
  if (!date) return ''
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

function ShareBar({ share }: { share: number }) {
  return (
    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-track">
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%` }} />
    </div>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-faint">{children}</p>
  )
}

export function MacroDetailSheet({ macro, onClose, meals, consumed, explanation }: MacroDetailSheetProps) {
  const [tab, setTab] = useState<'origem' | 'meta'>('origem')
  const [openMeal, setOpenMeal] = useState<string | null>(null)

  useEffect(() => {
    if (!macro) return
    setTab('origem')
    setOpenMeal(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [macro, onClose])

  const breakdown = useMemo(() => (macro ? breakdownByMeal(meals, macro) : null), [macro, meals])

  const goal = explanation?.todayGoal ?? 0
  const pct = goal > 0 ? `${Math.round((consumed / goal) * 100)}%` : '—'
  const remaining = goal - consumed

  return (
    <AnimatePresence>
      {macro && breakdown && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes de ${MACRO_LABELS[macro]}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 lg:items-center lg:p-6"
        >
          <motion.div
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-2xl border border-line bg-surface-2 lg:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 pb-4 pt-5">
              <div>
                <p className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-accent">
                  {MACRO_LABELS[macro]} hoje
                </p>
                <p className="tnum mt-1 font-display text-2xl font-semibold text-fg">
                  {formatAmount(consumed, macro)}
                  <span className="text-base font-normal text-muted"> de {formatAmount(Math.max(goal, 0), macro)}</span>
                </p>
                <p className="tnum mt-0.5 text-xs text-faint">
                  {pct} da meta ·{' '}
                  {remaining >= 0 ? (
                    <>faltam {formatAmount(remaining, macro)}</>
                  ) : (
                    <span className="text-accent-soft">passou {formatAmount(-remaining, macro)}</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:text-fg"
              >
                ✕
              </button>
            </div>

            <div className="flex gap-2 px-5 pt-3" role="tablist">
              {(
                [
                  ['origem', 'De onde veio'],
                  ['meta', 'Cálculo da meta'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === key
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-line text-muted hover:border-accent/60 hover:text-fg'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-4">
              {tab === 'origem' &&
                (breakdown.meals.length === 0 ? (
                  <p className="py-6 text-center text-sm text-faint">Nenhuma refeição registrada hoje.</p>
                ) : (
                  <div className="flex flex-col gap-6">
                    {breakdown.topItems.length > 0 && (
                      <section>
                        <SectionTitle>Maiores fontes</SectionTitle>
                        <ul className="mt-2 flex flex-col gap-2.5">
                          {breakdown.topItems.slice(0, 5).map((item, i) => (
                            <li key={`${item.mealName}-${item.name}-${i}`}>
                              <div className="flex items-baseline justify-between gap-3 text-sm">
                                <span className="min-w-0 truncate text-fg">
                                  {item.name}
                                  {item.quantity && <span className="text-faint"> · {item.quantity}</span>}
                                </span>
                                <span className="tnum shrink-0 font-semibold text-fg">
                                  {formatAmount(item.value, macro)}
                                </span>
                              </div>
                              <ShareBar share={breakdown.total > 0 ? item.value / breakdown.total : 0} />
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    <section>
                      <SectionTitle>Por refeição</SectionTitle>
                      <ul className="mt-2 flex flex-col gap-2">
                        {breakdown.meals.map((meal) => {
                          const expanded = openMeal === meal.id
                          return (
                            <li key={meal.id} className="rounded-xl border border-line bg-bg">
                              <button
                                type="button"
                                onClick={() => setOpenMeal(expanded ? null : meal.id)}
                                aria-expanded={expanded}
                                className="w-full px-3 py-2.5 text-left"
                              >
                                <div className="flex items-baseline justify-between gap-3">
                                  <span className="min-w-0 truncate text-sm text-fg">
                                    {meal.at && <span className="tnum text-faint">{timeLabel(meal.at)} · </span>}
                                    {meal.name}
                                  </span>
                                  <span className="tnum shrink-0 text-sm font-semibold text-fg">
                                    {formatAmount(meal.value, macro)}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between text-xs text-faint">
                                  <span>{percent(meal.share)} do dia</span>
                                  <span>{expanded ? 'ocultar ▴' : 'ver alimentos ▾'}</span>
                                </div>
                                <ShareBar share={meal.share} />
                              </button>
                              {expanded && (
                                <ul className="border-t border-line px-3 py-2">
                                  {meal.items.map((item, i) => (
                                    <li key={`${item.name}-${i}`} className="flex items-baseline justify-between gap-3 py-1 text-xs">
                                      <span className="min-w-0 truncate text-muted">
                                        {item.name}
                                        {item.quantity && <span className="text-faint"> · {item.quantity}</span>}
                                      </span>
                                      <span className="tnum shrink-0 text-fg">{formatAmount(item.value, macro)}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  </div>
                ))}

              {tab === 'meta' && explanation && (
                <div className="flex flex-col gap-6">
                  <section>
                    <SectionTitle>Passo a passo</SectionTitle>
                    <ol className="mt-2 flex flex-col divide-y divide-line rounded-xl border border-line bg-bg">
                      {explanation.steps.map((step) => (
                        <li key={step.label} className="flex items-start justify-between gap-3 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className={`text-sm ${step.emphasized ? 'font-semibold text-accent' : 'text-fg'}`}>
                              {step.label}
                            </p>
                            {step.hint && <p className="text-xs text-faint">{step.hint}</p>}
                          </div>
                          <p
                            className={`tnum shrink-0 text-sm font-semibold ${step.emphasized ? 'text-accent' : 'text-fg'}`}
                          >
                            {step.value}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </section>

                  {explanation.weekly && explanation.previousDays.length > 0 && (
                    <section>
                      <SectionTitle>Dias anteriores desta semana</SectionTitle>
                      <ul className="mt-2 flex flex-col divide-y divide-line rounded-xl border border-line bg-bg">
                        {explanation.previousDays.map((d) => (
                          <li key={d.dayIndex} className="tnum flex items-center justify-between gap-3 px-3 py-2 text-sm">
                            <span className="text-muted">Dia {d.dayIndex}</span>
                            <span className="text-fg">{formatAmount(d.value, macro)}</span>
                            <span
                              className={`w-24 text-right text-xs ${d.vsBase > 0 ? 'text-accent-soft' : 'text-faint'}`}
                            >
                              {d.vsBase > 0 ? '+' : d.vsBase < 0 ? '−' : ''}
                              {formatAmount(Math.abs(d.vsBase), macro)} da meta
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {explanation.notes.length > 0 && (
                    <section className="flex flex-col gap-2">
                      {explanation.notes.map((note) => (
                        <p key={note} className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-fg">
                          {note}
                        </p>
                      ))}
                    </section>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
