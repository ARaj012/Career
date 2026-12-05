import { describe, expect, it } from 'vitest'
import { validEndpoint } from './push'

describe('validEndpoint', () => {
  it('accepts the browsers’ push services only', () => {
    expect(validEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
    expect(validEndpoint('https://web.push.apple.com/abc')).toBe(true)
    expect(validEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(validEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true)
    expect(validEndpoint('https://evil.example/fcm.googleapis.com')).toBe(false)
    expect(validEndpoint('http://fcm.googleapis.com/x')).toBe(false)
    expect(validEndpoint('https://googleapis.com.evil.io/x')).toBe(false)
    expect(validEndpoint('not a url')).toBe(false)
  })
})
