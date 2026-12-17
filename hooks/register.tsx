import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit } from '../types'

const limits = atom({ plugin: 'xp-bar', key: 'limits' } as const, [] as Limit[])

const BARS = [
  { kind: 'five_hour', label: '5h ' },
  { kind: 'seven_day', label: 'Wk ' },
] as const

const keep = (xs: readonly Limit[]): Limit[] =>
  xs.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }))

function until(resetsAt: string | undefined, now: number): string {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt) - now
  if (!Number.isFinite(ms) || ms <= 0) return ' · resetting'
  const m = Math.round(ms / 60000)
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const mm = m % 60
  return d > 0 ? ` · ${d}d ${h}h` : h > 0 ? ` · ${h}h ${mm}m` : ` · ${mm}m`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    const u = await $.session.usage()
    await update($, limits, () => keep(u.rateLimits))
    return r
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await update($, limits, () => keep(e.rateLimits))
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const all = await read($, limits)
    const rows = BARS.flatMap(b => {
      const l = all.find(x => x.kind === b.kind)
      return l ? [{ ...b, limit: l }] : []
    })
    if (rows.length === 0) return next(e)

    const now = await $.clock.now()
    const items = rows.map(({ kind, label, limit }) => {
      const pct = Math.max(0, Math.min(100, limit.percentUsed))
      return { kind, label: label.trim(), pct, suffix: `${Math.round(pct)}%${until(limit.resetsAt, now)}` }
    })

    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      const half = Math.floor(e.props.bodyColumns / items.length)
      return (
        <Box flexDirection="row">
          {items.map(({ kind, label, pct, suffix }) => {
            const width = Math.max(6, half - label.length - suffix.length - 4)
            const filled = Math.round((pct / 100) * width)
            return (
              <Box key={kind} flexDirection="row">
                <Text dimColor>{`${label} `}</Text>
                <Text color="#ffffff">{'━'.repeat(filled)}</Text>
                <Text dimColor>{'─'.repeat(width - filled)}</Text>
                <Text dimColor>{` ${suffix}  `}</Text>
              </Box>
            )
          })}
        </Box>
      )
    }

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const Svg = 'Svg' in ui ? ui.Svg : undefined
    const bar = (pct: number) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="2" viewBox="0 0 1000 2" preserveAspectRatio="none">` +
      `<rect width="1000" height="2" fill="#ffffff" fill-opacity="0.18"/>` +
      `<rect width="${pct * 10}" height="2" fill="#ffffff"/></svg>`

    return (
      <Box flexDirection="row" alignItems="center" gap={2}>
        {items.map(({ kind, label, pct, suffix }) => (
          <Box key={kind} flexDirection="row" alignItems="center" flexGrow={1} gap={1}>
            <Text dimColor size="caption">{label}</Text>
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              {Svg ? (
                <Svg source={bar(pct)} alt={`${label} ${Math.round(pct)}% used`} height={2} />
              ) : (
                <Text dimColor size="caption">{`${Math.round(pct)}%`}</Text>
              )}
            </Box>
            <Box flexShrink={0}>
              <Text dimColor size="caption">{suffix.replace(/ /g, ' ')}</Text>
            </Box>
          </Box>
        ))}
      </Box>
    )
  })
}
