import { expect, test } from 'vitest'
import { removeContacts } from '../../src/ai'
import { toDrafts } from '../../src/ai/readProject'

const goneFrom = (text: string, ...secrets: string[]) => { for (const s of secrets) expect(removeContacts(text).text).not.toContain(s) }

test('8-digit phone numbers written in groups (Denmark, Norway, Singapore)', () => goneFrom('Ana, tlf. 45 12 34 56, budget', '34 56'))
test('phone number with non-breaking hyphens, as PDFs often have', () => goneFrom('Ana 040\u2011123\u20114567', '4567'))
test('two phone numbers on two lines', () => goneFrom('040 123 45 67\n050 123 45 67', '45 67'))
test('phone number with a group that looks like a year', () => goneFrom('Ana 050 2024 456', '2024 456'))
test('web address without a path', () => goneFrom('Portfolio: anatest.example.fi', 'anatest'))
test('LinkedIn address broken over two lines, as in PDFs', () => goneFrom('www.linkedin.com/in/ana-\ntest-1234567 (LinkedIn)', '1234567'))
test('email with spaces or (at)', () => goneFrom('ana @ example.com, bo (at) example.com', 'ana @ example.com', 'bo (at) example.com'))

test('ranges of money or guests stay', () => {
  for (const s of ['budget 25 000-30 000 euros', '5 000 - 10 000 people']) expect(removeContacts(s).text).toBe(s)
})
test('large amounts stay', () => expect(removeContacts('a 120 000 000 euro fund').count).toBe(0))
test('skills with a dot and a slash stay', () => {
  for (const s of ['Node.js/React', 'ASP.net/C#']) expect(removeContacts(s).text).toBe(s)
})
test('short date ranges stay', () => expect(removeContacts('01.03.24-15.04.24').count).toBe(0))

test('a day that does not exist becomes empty', () => expect(toDrafts({ projects: [{ name: 'X', end: '2025-02-29' }] })[0].end).toBe(''))

test('more ways of writing contact details', () => {
  for (const c of ['+358\u201340\u2013123\u20134567', 'ana@\nexample.com', 'anasilva.com', '12 34 56 78', '1234567', '612 345 678', '+358 40\n123 4567', 'LinkedIn.com/in/Ana', 'WWW.EXAMPLE.COM', '0401234567'])
    expect(removeContacts(`Ana ${c}, budget`).text, c).toMatch(/^Ana \[(email|link|phone) removed\],? budget$/)
})
test('more ordinary text stays', () => {
  for (const s of ['the budget.No more', 'report.pdf', 'Vue.js, Node.js', 'ASP.net', '05/2024 - 06/2025', 'in 2024 1200 guests', '1.3.24 - 15.4.24', '2 500 000 euros', 'e.g. choir i.e. singing'])
    expect(removeContacts(s), s).toEqual({ text: s, count: 0 })
})
test('a year on the line after a phone number stays', () => expect(removeContacts('040 123 4567\n2025 open day').text).toBe('[phone removed]\n2025 open day'))
