import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'

const root = resolve(import.meta.dirname, '..')

// GitHub Actions downloads `uses: forbiddenlink/ally@<sha>` as a `git archive` tarball, which drops
// every path marked export-ignore. action.yml then runs `pnpm install` and `pnpm run build:all`
// inside that tarball, so every file the build reads must survive the export. When tsconfig.json
// was export-ignored, `tsc` printed its help text and exited 1 in every consumer repo, and their
// continue-on-error step hid it.
const actionBuildInputs = [
  'action.yml',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'src/cli.ts',
  'mcp-server/package.json',
  'mcp-server/tsconfig.json',
]

function exportIgnored(path: string): boolean {
  const out = execFileSync('git', ['check-attr', 'export-ignore', '--', path], {
    cwd: root,
    encoding: 'utf8',
  })
  return out.trim().endsWith(': set')
}

describe('action tarball', () => {
  for (const path of actionBuildInputs) {
    it(`ships ${path} so the action can build in consumer repos`, () => {
      assert.strictEqual(exportIgnored(path), false, `${path} is export-ignore in .gitattributes`)
    })
  }
})
