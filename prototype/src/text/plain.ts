/** Text of a note without its Markdown, for lists and search results. */
export const plain = (text: string): string => text
  .replace(/^---\n[\s\S]*?\n---\n/, '')
  .replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, target: string, name?: string) => name ?? (target.split('#')[0] || target.slice(1)))
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[[ x]\]\s+)?/gm, '')
  .replace(/^\s*\|?[\s|:-]*-{3,}[\s|:-]*$/gm, '')
  .replace(/\s*\|\s*/g, ' ')
  .replace(/```\w*|\*\*|__|[*`]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
