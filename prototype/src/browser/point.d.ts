/** One part of a page, as a person pointed at it. */
export interface Pointed {
  /** In words, such as Heading “Every morning”. */
  name: string
  kind: string
  words: string
  /** Where it stands in the page, as a selector. */
  path: string
  html: string
  box: { x: number; y: number; width: number; height: number }
}
export function point(doc: Document): Promise<Pointed | null>
