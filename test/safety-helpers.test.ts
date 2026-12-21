/**
 * Tests for the URL, sandbox and Node-version guards.
 */

import assert from 'node:assert'
import { describe, it } from 'node:test'
import { meetsMinNodeVersion } from '../dist/commands/doctor.js'
import { assertHttpUrl, chromeSandboxArgs } from '../dist/utils/browser.js'

describe('assertHttpUrl', () => {
  it('accepts http and https', () => {
    assert.doesNotThrow(() => assertHttpUrl('http://localhost:3000'))
    assert.doesNotThrow(() => assertHttpUrl('https://example.com/page?q=1'))
  })

  it('rejects other schemes', () => {
    for (const url of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,hi',
      'chrome://settings',
    ]) {
      assert.throws(() => assertHttpUrl(url), /Only http and https/, url)
    }
  })

  it('rejects text that is not a URL', () => {
    assert.throws(() => assertHttpUrl('not a url'), /Invalid URL/)
  })
})

describe('chromeSandboxArgs', () => {
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0

  it('keeps the sandbox by default, CI included', { skip: isRoot && 'running as root' }, () => {
    assert.deepStrictEqual(chromeSandboxArgs({}), [])
    assert.deepStrictEqual(chromeSandboxArgs({ CI: 'true' }), [])
  })

  it('disables the sandbox only on explicit opt-out', () => {
    assert.deepStrictEqual(chromeSandboxArgs({ ALLY_NO_SANDBOX: '1' }), [
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ])
  })
})

describe('meetsMinNodeVersion', () => {
  it('enforces the 20.17 floor from package.json engines', () => {
    assert.strictEqual(meetsMinNodeVersion('20.17.0'), true)
    assert.strictEqual(meetsMinNodeVersion('20.18.1'), true)
    assert.strictEqual(meetsMinNodeVersion('22.0.0'), true)
    assert.strictEqual(meetsMinNodeVersion('20.16.0'), false)
    assert.strictEqual(meetsMinNodeVersion('18.20.4'), false)
  })
})
