/** The date on the user's own clock as YYYY-MM-DD (toISOString would give yesterday just after midnight in Finland). */
export const localDay = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
