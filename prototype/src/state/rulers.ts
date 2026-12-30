import type { Ruler } from './ui'

export interface Person { id: Exclude<Ruler, 'plain'>; name: string; own: string; line: string; face: [x: number, y: number, size: number]; shape: number }

/** Sources for the drawings and the sentences: experiments/looks/rulers/SOURCES.md */
export const rulers: Person[] = [
  { id: 'alexander', name: 'Alexander the Great', own: 'ΑΛΕΞΑΝΔΡΟΣ', line: 'Undefeated in battle. His empire broke apart soon after he died.', face: [0.52, 0.42, 0.5], shape: 1 },
  { id: 'qin', name: 'Qin Shi Huang', own: '秦始皇', line: 'Planned a dynasty for ten thousand generations. It lasted about fifteen years.', face: [0.5, 0.3, 0.62], shape: 1189 / 1100 },
  { id: 'caesar', name: 'Julius Caesar', own: 'CAESAR', line: 'Refused a crown. His name became the word for emperor.', face: [0.55, 0.2, 0.42], shape: 1368 / 1100 },
  { id: 'genghis', name: 'Genghis Khan', own: 'ЧИНГИС ХААН', line: 'Began the largest land empire in history. Nobody knows where he is buried.', face: [0.56, 0.47, 0.5], shape: 1522 / 1100 },
]
export const rulerName = (id: Ruler) => rulers.find(r => r.id === id)?.name ?? 'Plain'

/** `paper` holds the light parts of a drawing and `ink` the dark ones. The style sheet gives them a color. */
export const art = (id: string, part: 'paper' | 'ink') => `url("${new URL(`rulers/${id}-${part}.webp`, document.baseURI)}")`

/** Where to put the drawing so that a round window shows the face. */
export function coin({ id, face: [x, y, size], shape }: Person) {
  const place = (at: number, part: number) => ((at - part / 2) / (1 - part)) * 100 + '%'
  return { '--art': art(id, id === 'alexander' ? 'ink' : 'paper'), '--face': place(x, size) + ' ' + place(y, size / shape), '--face-size': 100 / size + '% auto' } as React.CSSProperties
}
