import type { TellGroup } from './tells'

// One hue for each kind of evidence. `colour` fills marks on a chart and `ink`
// is a lighter step for thin lines, icons and numbers over video. Neighbours
// in this order stay distinct with every common form of colour blindness.
export const palette: Record<TellGroup, { colour: string; ink: string }> = {
  Mismatch: { colour: '#f2664f', ink: '#ff9a88' },
  Words: { colour: '#9d86f0', ink: '#beb0ff' },
  Voice: { colour: '#1fb3ae', ink: '#64d8d2' },
  Eyes: { colour: '#4590ea', ink: '#7fbaff' },
  Face: { colour: '#c99527', ink: '#f4c566' },
  Body: { colour: '#d5559c', ink: '#f78fc6' },
  'In sync': { colour: '#53ae4d', ink: '#93d98e' },
}
