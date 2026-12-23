import type { TellGroup } from './tells'

// One hue for each kind of evidence. `colour` fills marks on a chart, `ink` is
// a lighter step for thin lines, icons and numbers over video, and `paper` is a
// darker one for the printed case file. Neighbours in this order stay distinct
// with every common form of colour blindness.
export const palette: Record<TellGroup, { colour: string; ink: string; paper: string }> = {
  Mismatch: { colour: '#f2664f', ink: '#ff9a88', paper: '#d1452f' },
  Words: { colour: '#9d86f0', ink: '#beb0ff', paper: '#7350d6' },
  Voice: { colour: '#1fb3ae', ink: '#64d8d2', paper: '#009a8a' },
  Eyes: { colour: '#4590ea', ink: '#7fbaff', paper: '#2460d0' },
  Face: { colour: '#c79425', ink: '#f4c566', paper: '#a06f00' },
  Body: { colour: '#d5559c', ink: '#f78fc6', paper: '#bb3a83' },
  'In sync': { colour: '#53ae4d', ink: '#93d98e', paper: '#3a8c33' },
}
