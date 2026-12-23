import textFont from '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?url'
import numericFont from '@fontsource/spline-sans-mono/files/spline-sans-mono-latin-500-normal.woff2?url'
import { compareProfiles, profile, type Profile, type Range } from './baseline'
import { caseFile, exhibits } from './caseFile'
import { passage, type Comparison } from './contradictions'
import { fetchData, savedLooks, urlFor, type Analysis } from './model'
import type { Reaction } from './questions'
import type { Risk } from './risk'
import { savedGuesses } from './seat'
import { stills } from './stills'
import type { Tell } from './tells'

async function inline(url: string) {
  const blob = await (await fetch(url)).blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function saveCase(
  data: Analysis,
  found: {
    risk: Risk
    tells: Tell[]
    questions: Reaction[]
    usual: Profile | null
    baseline: Range | null
    focused: boolean
  },
) {
  const {
    report,
    signals: { frames },
  } = data
  const { risk, usual } = found
  // Only a scan that already ran. This never sends anything.
  const scanned = fetchData<{ pairs: Comparison[] | null }>(urlFor(report.id, 'contradictions')).catch(
    () => ({ pairs: null }),
  )
  const [images, text, numeric, looks, { pairs }] = await Promise.all([
    // The words and charts still make a report without the pictures.
    stills(data, exhibits(risk)).catch(() => new Map<number, string>()),
    inline(textFont),
    inline(numericFont),
    savedLooks(report.id),
    scanned,
  ])
  const page = caseFile({
    ...found,
    report,
    frames,
    changes: (index) => {
      const t = frames[index][0]
      return usual ? compareProfiles(profile(frames, risk.runs, { start: t - 5, end: t + 5 }), usual) : []
    },
    clashes: (pairs ?? []).map((pair) => ({
      ...pair,
      earlier: passage(report.transcript, pair.earlier),
      later: passage(report.transcript, pair.later),
    })),
    looks,
    guess: savedGuesses().find((g) => g.id === report.id),
    stills: images,
    fonts: { text, numeric },
    made: new Date(),
  })
  const url = URL.createObjectURL(new Blob([page], { type: 'text/html' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'liar-liar-' + (report.videoId || report.id) + '-case-file.html'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
