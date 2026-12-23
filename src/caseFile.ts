import { measures, type Change, type Range } from './baseline.ts'
import { finish, onset, patterns } from './combinations.ts'
import { timecode } from './frames.ts'
import { lookAt, sentence, verdicts } from './looks.ts'
import type { Frame, Look, Report } from './model'
import { fieldNotes } from './notes.ts'
import { palette } from './palette.ts'
import { isCluster, rankReactions, type Reaction } from './questions.ts'
import type { Risk } from './risk'
import { peaks, ticks, tickStep } from './rollScale.ts'
import { strongest, whichLied, type Guess } from './seat.ts'
import type { Tell, TellGroup } from './tells'
import { css } from './caseFileStyle.ts'

// Build one self-contained page that opens anywhere and prints cleanly. Every
// string from a video or transcript goes through esc() on its way in.
export type Clash = {
  kind: string
  hook: string
  explanation: string
  earlier: { start: number; text: string }
  later: { start: number; text: string }
}
export type CaseInput = {
  report: Report
  frames: Frame[]
  risk: Risk
  tells: Tell[]
  questions: Reaction[]
  // How each exhibit compares with the chosen baseline.
  changes: (index: number) => Change[]
  baseline: Range | null
  focused: boolean
  clashes: Clash[]
  looks: Look[]
  guess?: Guess
  // Data URLs by frame index, and the app’s own fonts.
  stills: Map<number, string>
  fonts: { text: string; numeric: string }
  made: Date
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const esc = (text: unknown) => String(text).replace(/[&<>"']/g, (c) => entities[c])

const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
const count = (n: number, one: string, many = one + 's') => (words[n] ?? n) + ' ' + (n === 1 ? one : many)
const amount = (n: number) => (n >= 20 ? Math.round(n) : n.toFixed(1))
const clip = (text: string, limit: number) =>
  text.length <= limit
    ? text
    : text.slice(0, text.lastIndexOf(' ', limit)).replace(/[\s,;:.–-]+$/, '') + '…'

// The strongest peaks. A quiet recording still shows its best one.
export function exhibits(risk: Pick<Risk, 'peaks' | 'scores' | 'drivers'>, limit = 5) {
  const named = risk.peaks.filter((i) => risk.drivers[i])
  const loud = named.filter((i) => risk.scores[i] >= 35)
  return (loud.length ? loud : named.slice(0, 1)).slice(0, limit)
}

const changed = ({ measure, now, usual, ratio }: Change) =>
  `${measures[measure][ratio > 1 ? 'more' : 'less']} <span class="number">${amount(usual)} → ${amount(now)} ${measures[measure].unit}</span>`

const heat = (score: number) => (score >= 70 ? '#c8402c' : score >= 35 ? '#b27400' : '#17855a')

function chart({ report, frames, risk, tells }: CaseInput, picks: number[]) {
  const { duration } = report
  const left = 84,
    width = 716,
    top = 48,
    height = 92,
    base = top + height
  const x = (t: number) => left + (Math.min(t, duration) / duration) * width
  const y = (score: number) => base - (score / 100) * height
  const n = (v: number) => v.toFixed(1)

  const columns = peaks(risk.scores, frames, 0, duration, width)
  let line = '',
    area = '',
    last = -1
  columns.forEach((i, k) => {
    if (i < 0) return
    const joined = last >= 0 && k - last < 3 && risk.runs[i] === risk.runs[columns[last]]
    if (!joined) {
      if (last >= 0) area += `V${base}Z`
      area += `M${left + k} ${base}`
    }
    const at = `${left + k} ${n(y(risk.scores[i]))}`
    line += (joined ? 'L' : 'M') + at
    area += 'L' + at
    last = k
  })
  if (last >= 0) area += `V${base}Z`

  const lanes = (Object.keys(palette) as TellGroup[])
    .map((group) => ({ group, items: tells.filter((t) => t.group === group) }))
    .filter((lane) => lane.items.length)
  const bottom = base + 14 + lanes.length * 17
  const marks = ticks(duration, tickStep(duration, width))
  // Neighbouring pins take turns on two rows.
  const rows: number[] = []
  const pins = picks
    .map((index, k) => ({ index, number: k + 1, at: x(frames[index][0]) }))
    .sort((a, b) => a.at - b.at)
    .map((pin) => {
      const row = rows[0] == null || pin.at - rows[0] >= 24 ? 0 : 1
      rows[row] = pin.at
      return { ...pin, y: row ? 35 : 12 }
    })
  return `<svg class="chart" viewBox="0 0 804 ${bottom + 24}" role="img" aria-label="Lie risk and tells across the recording">
<defs>
<pattern id="grid" width="11" height="11" patternUnits="userSpaceOnUse" x="${left}" y="${top}"><path d="M11 0H0V11" fill="none" stroke="#dcebe3" stroke-width=".7"/></pattern>
<linearGradient id="heat" gradientUnits="userSpaceOnUse" x1="0" y1="${base}" x2="0" y2="${top}"><stop offset="0" stop-color="#17855a"/><stop offset=".34" stop-color="#17855a"/><stop offset=".5" stop-color="#b27400"/><stop offset=".75" stop-color="#c8402c"/></linearGradient>
</defs>
<rect x="${left}" y="${top}" width="${width}" height="${bottom - top}" fill="url(#grid)"/>
${marks.map((t) => `<path d="M${n(x(t))} ${top}V${bottom}" stroke="#a8cdbb"/><text x="${n(x(t) + 3)}" y="${bottom + 15}" class="tick">${timecode(t)}</text>`).join('')}
<path d="${area}" fill="url(#heat)" opacity=".18"/>
<path d="${line}" fill="none" stroke="url(#heat)" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M${left} ${base}H${left + width}" stroke="#12201c" stroke-width=".8"/>
<text x="0" y="${base - height / 2 + 4}" class="lane">Lie risk</text>
<text x="${left - 7}" y="${top + 9}" class="tick end">100</text><text x="${left - 7}" y="${base}" class="tick end">0</text>
${lanes
  .map(({ group, items }, i) => {
    const at = base + 14 + i * 17
    return `<text x="0" y="${at + 9}" class="lane">${group}</text><text x="${left - 7}" y="${at + 9}" class="tick end">${items.length}</text>${items
      .map(
        (t) =>
          `<rect x="${n(x(t.start))}" y="${at}" width="${n(Math.max(2, x(t.end) - x(t.start)))}" height="11" rx="1" fill="${palette[group].paper}"/>`,
      )
      .join('')}`
  })
  .join('')}
${pins
  .map(
    (p) =>
      `<path d="M${n(p.at)} ${p.y}V${n(y(risk.scores[p.index]))}" stroke="#12201c" stroke-width=".8"/><circle cx="${n(p.at)}" cy="${p.y}" r="10.5" fill="#12201c"/><text x="${n(p.at)}" y="${p.y + 4}" class="pin">${p.number}</text>`,
  )
  .join('')}
</svg>`
}

function meter(score: number) {
  const filled = Math.round(score / 5)
  return `<span class="meter" style="--heat:${heat(score)}" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => (i < filled ? '<b></b>' : '<i></i>')).join('')}</span>`
}

function quoted(report: Report, start: number, end: number, tells: Tell[]) {
  const lines = report.transcript.filter((s) => s.end > start - 0.4 && s.start < end + 0.4)
  let text = clip(lines.map((s) => s.text.trim()).join(' '), 300)
  if (!text) return ''
  // Transcript lines break anywhere. Show when a sentence was already under way.
  if (/^[a-z]/.test(text) && !/^i\b/.test(text)) text = '…' + text
  text = text.replace(/[,;:–-]$/, '…')
  const phrase = tells
    .map((t) => t.phrase ?? t.word)
    .find((p) => p && text.toLowerCase().includes(p.toLowerCase()))
  const at = phrase ? text.toLowerCase().indexOf(phrase.toLowerCase()) : -1
  return `<blockquote>${
    at < 0
      ? esc(text)
      : esc(text.slice(0, at)) +
        '<mark>' +
        esc(text.slice(at, at + phrase!.length)) +
        '</mark>' +
        esc(text.slice(at + phrase!.length))
  }</blockquote>`
}

export function caseFile(input: CaseInput) {
  const { report, frames, risk, questions, clashes, looks, stills, guess, baseline } = input
  const picks = exhibits(risk)
  const second = (tell: Tell) => {
    const look = lookAt(looks, tell)
    return look
      ? `<p>Second look: ${verdicts[look.visible].toLowerCase()}. ${esc(sentence(look.seen))}</p>`
      : ''
  }
  const link = (t: number, label = timecode(t)) =>
    report.videoId
      ? `<a class="number" href="https://youtu.be/${encodeURIComponent(report.videoId)}?t=${Math.max(0, Math.floor(t - 1))}">${label}</a>`
      : `<span class="number">${label}</span>`

  const length =
    report.duration >= 90
      ? count(Math.round(report.duration / 60), 'minute')
      : count(Math.round(report.duration), 'second')
  const seat = !!report.questions?.length
  const pick = seat ? strongest(questions) : null
  const best = picks[0] == null ? null : { index: picks[0], tells: risk.drivers[picks[0]]!.tells }
  const lead = pick
    ? `Liar Liar picked question ${pick.number}.` +
      (guess
        ? guess.lies.includes(pick.number)
          ? ' It was a lie.'
          : guess.lies.length
            ? ` It was true, and ${whichLied(guess.lies)}.`
            : ' Every answer was true.'
        : '')
    : best
      ? `${count(picks.length, 'moment')} ${picks.length === 1 ? 'stands' : 'stand'} out in ${length.toLowerCase()}. ` +
        (best.tells.length > 1
          ? `The busiest comes at ${timecode(frames[best.index][0])}, where ${count(best.tells.length, 'tell').toLowerCase()} land close together.`
          : `It comes at ${timecode(frames[best.index][0])} from a single tell.`)
      : `Nothing scored in ${length.toLowerCase()}.`

  const moments = picks.map((index, k) => {
    const driver = risk.drivers[index]!
    const tells = [...driver.tells].sort((a, b) => a.at - b.at)
    const from = Math.min(...tells.map(onset))
    const to = Math.max(from + 0.001, ...tells.map((t) => Math.max(finish(t), t.at)))
    const place = (t: number) => ((100 * (t - from)) / (to - from)).toFixed(1)
    const time = frames[index][0]
    const still = stills.get(index)
    const changes = input.changes(index).filter((c) => c.notable)
    return `<article class="moment">
<header><b class="flag">${k + 1}</b><h3>${link(time)}</h3>${meter(risk.scores[index])}<strong class="number" style="color:${heat(risk.scores[index])}">${risk.scores[index]}</strong></header>
<div class="body">
${still ? `<img src="${still}" alt="Frame at ${timecode(time, true)}">` : ''}
<ul>${tells
      .map(
        (
          t,
        ) => `<li style="--ink:${palette[t.group].paper}"><div><b>${esc(t.title)}</b><span class="number">+${(t.at - tells[0].at).toFixed(1)}s</span></div>
<span class="window" aria-hidden="true"><i style="left:${place(onset(t))}%;right:${(100 - +place(Math.max(finish(t), t.at))).toFixed(1)}%"></i></span>
<p>${esc(t.detail)}</p>${second(t)}</li>`,
      )
      .join('')}</ul>
</div>
${quoted(report, from, to, tells)}
${
  changes.length
    ? `<p class="changes">Compared with their baseline: ${changes
        .map((c) => {
          const text = changed(c)
          return text[0].toLowerCase() + text.slice(1)
        })
        .join(', ')}.</p>`
    : ''
}
${driver.patterns.map((id) => `<p class="pattern"><b>${esc(patterns[id].label)}.</b> ${esc(patterns[id].note)} <a href="${esc(patterns[id].url)}">${esc(patterns[id].source)}</a></p>`).join('')}
</article>`
  })

  const asked = seat ? questions : rankReactions(questions).filter(isCluster).slice(0, 6)
  const replies = asked.map((r) => {
    const flag = r.control ? '' : r === pick ? ' picked' : isCluster(r) ? ' hot' : ''
    const truth = guess && !r.control ? (guess.lies.includes(r.number) ? 'Lie' : 'True') : ''
    const signs = [
      ...r.tells.map(
        (t) =>
          `<span style="--ink:${palette[t.group].paper}">${esc(t.title)} <span class="number">+${Math.max(0, t.at - r.end).toFixed(1)}s</span></span>`,
      ),
      ...r.changes
        .filter((c) => c.notable && !r.control)
        .map((c) => `<span style="--ink:${palette[measures[c.measure].group].paper}">${changed(c)}</span>`),
    ]
    return `<li${r.control ? ' class="warm"' : ''}><b class="flag${flag}">${r.number}</b><div>
<h3>${link(r.start)} ${esc(clip(r.text, 220))}${truth && ` <em class="${truth.toLowerCase()}">${truth}</em>`}</h3>
${r.reply ? `<p>${esc(clip(r.reply.text, 220))}</p>` : ''}
<p class="signs">${signs.join('') || (r.visible ? 'No signs in the first five seconds' : 'The face is off camera')}</p></div></li>`
  })

  const kinds = new Map<string, Tell>()
  for (const t of [...picks.flatMap((i) => risk.drivers[i]!.tells), ...asked.flatMap((r) => r.tells)])
    if (!kinds.has(t.kind) && fieldNotes[t.kind]) kinds.set(t.kind, t)
  const order = Object.keys(palette)
  const notes = [...kinds.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))

  const day = (date: Date) =>
    date.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })
  const about = [
    report.channel,
    timecode(report.duration),
    ...(report.videoId
      ? [
          `<a href="https://www.youtube.com/watch?v=${encodeURIComponent(report.videoId)}">Watch the original</a>`,
        ]
      : []),
  ]
  const settings = [
    risk.seconds
      ? `Tells within ${risk.seconds} seconds count as one moment.`
      : 'Only tells that overlap count as one moment.',
    ...(input.focused ? ['One person was followed and everyone else left out.'] : []),
    ...(baseline
      ? [`Their baseline runs from ${timecode(baseline.start)} to ${timecode(baseline.end)}.`]
      : []),
    ...(picks.some((i) => risk.drivers[i]!.tells.some((t) => lookAt(looks, t)))
      ? ['GPT-6.3 Astra checked the frames for each second look.']
      : []),
  ]
  const section = (title: string, body: string, note = '') =>
    body && `<section><h2>${title}</h2>${note && `<p class="note">${note}</p>`}${body}</section>`

  const momentSection = section(
    'Moments',
    moments.join('\n'),
    input.focused || seat
      ? ''
      : 'These can belong to anyone on screen, including whoever asks the questions.',
  )
  const replySection = section(
    seat ? 'Questions' : 'Replies to watch',
    replies.length ? `<ol class="replies">${replies.join('')}</ol>` : '',
    'Former CIA interviewers count signs that start within five seconds of a question. A red number marks two or more different ones.' +
      (seat ? ' Green is the warm-up and amber is the pick.' : ''),
  )

  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(report.title)}, Liar Liar case file</title>
<style>${css(input.fonts)}</style>
</head>
<body>
<main>
<div class="top"><span class="brand"><svg viewBox="0 0 44 48" aria-hidden="true"><path fill="#17855a" d="M21.4 1C25 13 6 15 10 29c-3-1.7-4-4.6-4-7.6C-2 35 8 47 21.3 47 33 47 41 40 41 29.1c0-6.9-4-12.3-8-15.2.5 4.5-1.3 7.7-3.5 8.7C33.4 12.2 27.1 4.5 21.4 1Z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M0 32h13l3-6 4 12 4.5-18L29 32h14"/></svg>Liar Liar case file</span><span>${day(input.made)}</span></div>
<h1>${esc(report.title)}</h1>
<p class="about">${about.map((part, i) => (i === 0 ? esc(part) : part)).join('<i></i>')}</p>
<p class="lead">${esc(lead)}</p>
<p class="caveat">The score is a game. It adds points when movements, sounds and phrases land together, and it can’t show that anyone lied.</p>
<div class="strip">${chart(input, picks)}</div>
${seat ? replySection + momentSection : momentSection + replySection}
${section(
  'Statements that clash',
  clashes
    .map(
      (
        c,
      ) => `<article class="clash"><h3>${esc(c.hook)}</h3><div><p>${link(c.earlier.start)} ${esc(clip(c.earlier.text, 320))}</p><p>${link(c.later.start)} ${esc(clip(c.later.text, 320))}</p></div>
<p class="pattern"><b>${esc(c.kind)}.</b> ${esc(c.explanation)}</p></article>`,
    )
    .join(''),
  'GPT-6.3 Astra compared statements across the transcript. Play both before you decide.',
)}
${section(
  'What else could explain it',
  notes.length
    ? `<dl>${notes
        .map(
          (t) =>
            `<div><dt style="--ink:${palette[t.group].paper}">${esc(t.group === 'Mismatch' ? 'Words against gesture' : t.title)}</dt><dd>${esc(fieldNotes[t.kind].note)} <a href="${esc(fieldNotes[t.kind].source[1])}">${esc(fieldNotes[t.kind].source[0])}</a></dd></div>`,
        )
        .join('')}</dl>`
    : '',
)}
<footer>${settings.join(' ')} Measurements were made on this computer with MediaPipe and Praat.</footer>
</main>
</body>
</html>
`
}
