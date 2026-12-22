// Finds the usual ways of writing contact details. It cannot find every way, and the notice on screen says so.
const email = /(?:mailto:)?[\p{L}\p{N}._%+-]+\s{0,2}(?:@|[([]\s?at\s?[)\]])\s{0,2}[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu

const endings = 'com|org|net|edu|gov|info|biz|io|me|dev|app|ai|co|eu|fi|se|no|dk|is|ee|lv|lt|de|at|ch|nl|be|fr|es|pt|it|pl|cz|ie|uk|us|ca|au|nz|in|ru|ua|kz|uz|sg|jp'
const rest = String.raw`(?:[^\s<>"')\]]|(?<=[-_/=&?])\r?\n(?=[a-z0-9]))*` // long links are often broken over two lines in PDFs
const host = String.raw`(?<![\p{L}\p{N}.-])(?![Aa][Ss][Pp]\.)(?:[\p{L}\p{N}-]+\.)+`
const link = new RegExp([
  String.raw`(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|\b[Ww][Ww][Ww]\.)${rest}`,
  String.raw`${host}(?!(?:js|ts|jsx|tsx|py|md)\/)[A-Za-z]{2,}\/${rest}`,
  // Not "budget.No": an ending with only a first capital is a new sentence without a space.
  String.raw`${host}(?:${endings}|${endings.toUpperCase()})(?![\p{L}\p{N}])`,
].join('|'), 'gu')

const dash = String.raw`\-\u2010-\u2015\u2212`
const gap = String.raw` \t\u00a0\u2000-\u200a\u202f().\/${dash}` // spaces, brackets, dots, slashes and dashes
const phone = new RegExp([
  // Starts like a phone number, so it may go on to the next line, unless that line starts with a year.
  String.raw`(?<![\p{L}\p{N}])(?:\+|\(\+?|(?=0))\d(?:(?:[${gap}]|\r?\n(?!(?:19|20)\d\d(?!\d))){0,3}\d){6,}(?!\d)`,
  String.raw`(?<![\p{L}\p{N}])\d(?:[${gap}]{0,3}\d){6,}(?!\d)`,
].join('|'), 'gu')

const day = String.raw`(?:0?[1-9]|[12]\d|3[01])`, month = String.raw`(?:0?[1-9]|1[0-2])`, year = String.raw`(?:19|20)\d\d`
const fullDate = new RegExp(String.raw`\b(?:${year}[-.\/]${month}(?:[-.\/]${day})?|(?:\d{1,2}[.\/-])?\d{1,2}[.\/-]${year})\b`, 'g')
const shortDate = new RegExp(String.raw`\b${day}[.\/]${month}[.\/]\d\d\b`, 'g')
const bareYear = new RegExp(String.raw`\b${year}\b`, 'g')
const digits = (s: string) => s.replace(/\D/g, '').length
const isAmount = (s: string) => /^\d{1,3}(?:[\s.]\d{3})+$/.test(s.trim()) && (digits(s) < 9 || s.trim().endsWith('000'))

function isPhone(s: string) {
  if (s.startsWith('+')) return true
  if (!digits(s.replace(fullDate, '').replace(shortDate, '').replace(bareYear, ''))) return false
  const noDates = s.replace(fullDate, '')
  if (/^[(0]/.test(s)) return digits(noDates) >= 7
  const parts = s.split(new RegExp(`[${dash}]`))
  if (parts.length <= 2 && parts.every(isAmount)) return false
  return digits(noDates.replace(bareYear, '')) >= 7
}

/** Takes emails, links and phone numbers out of a text. Dates, years and amounts stay. `mark` is what is left in their place. */
export function removeContacts(text: string, mark = (kind: string, _found: string) => `[${kind} removed]`): { text: string; count: number } {
  let count = 0
  const swap = (kind: string, found: string) => { count++; return mark(kind, found) }
  const clean = text
    .replace(email, (s) => swap('email', s))
    .replace(link, (s) => swap('link', s))
    .replace(phone, (s) => (isPhone(s) ? swap('phone', s) : s))
  return { text: clean, count }
}
