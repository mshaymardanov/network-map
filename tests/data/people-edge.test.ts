import { expect, test } from 'vitest'
import { contactHref } from '../../src/data'

test('a phone field with two numbers or an extension never dials a made-up number', () => {
  for (const value of ['+358 00 000 0001 / +358 00 000 0002', '+358 00 000 0001 ext 25']) expect([null, 'tel:+358000000001']).toContain(contactHref({ kind: 'phone', value })?.split(/[,;]/)[0] ?? null)
})
