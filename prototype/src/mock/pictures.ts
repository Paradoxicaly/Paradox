import bread from './practice/our-bread.jpg?inline'
import sign from './practice/bakery-sign.woff2?inline'
import text from './practice/bakery-text.woff2?inline'

/** Files of the practice project that are not text. They travel inside the page, because it may load nothing. */
export const embedded: Record<string, string> = { 'our-bread.jpg': bread, 'bakery-sign.woff2': sign, 'bakery-text.woff2': text }

/** What the project keeps in place of the bytes. */
export const PICTURE = 'picture'
export const pictureOf = (path: string) => (/\.(jpg|png|webp)$/.test(path) ? embedded[path] : undefined)
export const sizeOf = (path: string) => Math.round((embedded[path]?.length ?? 0) * 0.75)
