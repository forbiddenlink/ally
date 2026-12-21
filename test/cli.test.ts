/**
 * Smoke tests for the built CLI: every subcommand answers --help, and
 * failures reach the process exit code where CI can see them.
 */

import assert from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, it } from 'node:test'

const cli = resolve(process.cwd(), 'dist/cli.js')

const commands = [
  'scan',
  'explain',
  'fix',
  'report',
  'init',
  'stats',
  'history',
  'badge',
  'watch',
  'learn',
  'crawl',
  'tree',
  'triage',
  'pr-check',
  'completion',
  'doctor',
  'health',
  'scan-storybook',
  'audit-palette',
]

function run(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf-8',
    timeout: 30_000,
    env: { ...process.env, NO_COLOR: '1' },
  })
}

describe('CLI --help', () => {
  for (const command of commands) {
    it(`${command} --help exits 0 and prints usage`, () => {
      const result = run([command, '--help'])
      assert.strictEqual(result.status, 0, result.stderr)
      assert.match(result.stdout, new RegExp(`Usage: ally ${command}`))
    })
  }
})

describe('CLI exit codes', () => {
  it('scan of a non-http URL exits non-zero', () => {
    const result = run(['scan', '--url', 'file:///etc/passwd'])
    assert.notStrictEqual(result.status, 0)
  })

  it('fix without a scan results file exits non-zero', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ally-cli-'))
    try {
      const result = run(['fix', '--dry-run'], dir)
      assert.notStrictEqual(result.status, 0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('an unknown command exits non-zero', () => {
    const result = run(['not-a-command'])
    assert.notStrictEqual(result.status, 0)
  })
})

describe('ally fix --yes', () => {
  const page = '<html lang="en"><body><button></button></body></html>'

  async function fixture(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'ally-fix-yes-'))
    await writeFile(join(dir, 'page.html'), page, 'utf-8')
    await mkdir(join(dir, '.ally'))
    const report = {
      summary: { totalViolations: 1, score: 90 },
      results: [
        {
          file: 'page.html',
          violations: [
            {
              id: 'button-name',
              impact: 'critical',
              description: 'Buttons must have discernible text',
              help: 'Buttons must have discernible text',
              helpUrl: 'https://example.com',
              tags: ['wcag2a'],
              nodes: [{ html: '<button></button>', target: ['button'], failureSummary: '' }],
            },
          ],
        },
      ],
    }
    await writeFile(join(dir, '.ally', 'scan.json'), JSON.stringify(report), 'utf-8')
    return dir
  }

  it('applies the suggested fix without prompting', async () => {
    const dir = await fixture()
    try {
      const result = run(['fix', '--yes'], dir)
      assert.strictEqual(result.status, 0, result.stderr)
      assert.notStrictEqual(await readFile(join(dir, 'page.html'), 'utf-8'), page)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('leaves files untouched with --dry-run', async () => {
    const dir = await fixture()
    try {
      const result = run(['fix', '--yes', '--dry-run'], dir)
      assert.strictEqual(result.status, 0, result.stderr)
      assert.strictEqual(await readFile(join(dir, 'page.html'), 'utf-8'), page)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
