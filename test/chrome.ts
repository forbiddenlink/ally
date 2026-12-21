/**
 * Decides whether browser-backed tests can run on this machine.
 *
 * Locally, a missing Chrome skips those tests with a reason instead of failing
 * them with a launch error. In CI a missing browser is a real failure, so the
 * tests always run there.
 */

import { existsSync } from 'node:fs'
import puppeteer from 'puppeteer'

function findChrome(): string | undefined {
  const fromEnv = process.env.PUPPETEER_EXECUTABLE_PATH
  if (fromEnv) {
    return existsSync(fromEnv) ? fromEnv : undefined
  }
  try {
    const bundled = puppeteer.executablePath()
    return existsSync(bundled) ? bundled : undefined
  } catch {
    return undefined
  }
}

export const chromeSkip: string | false =
  process.env.CI || findChrome()
    ? false
    : 'Chrome not found: set PUPPETEER_EXECUTABLE_PATH or run `npx puppeteer browsers install chrome`'
