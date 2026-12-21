/**
 * Tests for the accessibility scanner
 */

import assert from 'node:assert'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { resolve } from 'path'
import type { ScanResult, Violation } from '../dist/types/index.js'
import {
  AccessibilityScanner,
  calculateScore,
  createReport,
  findHtmlFiles,
  generateSummary,
} from '../dist/utils/scanner.js'
import { chromeSkip } from './chrome.js'

describe('AccessibilityScanner', { skip: chromeSkip }, () => {
  let scanner: AccessibilityScanner

  before(async () => {
    scanner = new AccessibilityScanner()
    await scanner.init()
  })

  after(async () => {
    await scanner.close()
  })

  it('should scan HTML file with violations', async () => {
    const testFile = resolve(process.cwd(), 'test-fixtures/bad-a11y.html')
    const result = await scanner.scanHtmlFile(testFile)

    assert.ok(result.violations.length > 0, 'Should find violations')
    assert.ok(result.timestamp, 'Should have timestamp')
    assert.ok(result.passes > 0, 'Should have some passing rules')
  })

  it('should scan clean HTML file', async () => {
    const testFile = resolve(process.cwd(), 'test-fixtures/good-a11y.html')
    const result = await scanner.scanHtmlFile(testFile)

    assert.strictEqual(result.violations.length, 0, 'Should find no violations')
  })

  it('should scan HTML string', async () => {
    const html = `
      <!DOCTYPE html>
      <html lang="en">
      <head><title>Test</title></head>
      <body><main><h1>Test</h1></main></body>
      </html>
    `
    const result = await scanner.scanHtmlString(html, 'test-string')

    assert.ok(result, 'Should return result')
    assert.strictEqual(result.file, 'test-string')
  })
})

describe('AccessibilityScanner.scanUrl with a connection that never closes', {
  skip: chromeSkip,
}, () => {
  // Analytics beacons, event streams and polling keep requests open, so the
  // page never reaches network idle even though it finished loading.
  let server: Server
  let url: string
  let scanner: AccessibilityScanner

  before(async () => {
    server = createServer((req, res) => {
      if (req.url === '/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write('data: open\n\n')
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end(
        '<!DOCTYPE html><html lang="en"><head><title>Live</title></head>' +
          '<body><main><h1>Live</h1></main>' +
          "<script>for (let i = 0; i < 3; i++) new EventSource('/stream')</script>" +
          '</body></html>'
      )
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    scanner = new AccessibilityScanner(15000)
    await scanner.init()
  })

  after(async () => {
    await scanner.close()
    server.closeAllConnections()
    server.close()
  })

  it('scans the page instead of timing out', async () => {
    const result = await scanner.scanUrl(url)

    assert.strictEqual(result.url, url)
    assert.ok(result.passes > 0, 'Should have some passing rules')
  })

  it('extracts links instead of timing out', async () => {
    const links = await scanner.extractLinks(url)

    assert.ok(Array.isArray(links))
  })
})

describe('calculateScore', () => {
  it('should return 100 for no violations', () => {
    const results: ScanResult[] = [
      {
        url: 'test',
        timestamp: new Date().toISOString(),
        violations: [],
        passes: 50,
        incomplete: 0,
      },
    ]

    const score = calculateScore(results)
    assert.strictEqual(score, 100)
  })

  it('should penalize critical violations heavily', () => {
    const criticalViolation: Violation = {
      id: 'test',
      impact: 'critical',
      description: 'Test',
      help: 'Test help',
      helpUrl: 'https://example.com',
      tags: [],
      nodes: [{ html: '<div>', target: ['div'], failureSummary: '' }],
    }

    const results: ScanResult[] = [
      {
        url: 'test',
        timestamp: new Date().toISOString(),
        violations: [criticalViolation],
        passes: 50,
        incomplete: 0,
      },
    ]

    const score = calculateScore(results)
    assert.ok(score < 100, 'Score should be reduced')
    assert.ok(score <= 75, 'Critical violation should reduce score significantly')
  })

  it('should penalize minor violations lightly', () => {
    const minorViolation: Violation = {
      id: 'test',
      impact: 'minor',
      description: 'Test',
      help: 'Test help',
      helpUrl: 'https://example.com',
      tags: [],
      nodes: [{ html: '<div>', target: ['div'], failureSummary: '' }],
    }

    const results: ScanResult[] = [
      {
        url: 'test',
        timestamp: new Date().toISOString(),
        violations: [minorViolation],
        passes: 50,
        incomplete: 0,
      },
    ]

    const score = calculateScore(results)
    assert.ok(score >= 95, 'Minor violation should only reduce score slightly')
  })
})

describe('generateSummary', () => {
  it('should count violations by severity', () => {
    const results: ScanResult[] = [
      {
        url: 'test',
        timestamp: new Date().toISOString(),
        violations: [
          {
            id: 'a',
            impact: 'critical',
            description: '',
            help: '',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
          {
            id: 'b',
            impact: 'serious',
            description: '',
            help: '',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
          {
            id: 'c',
            impact: 'serious',
            description: '',
            help: '',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
        ],
        passes: 0,
        incomplete: 0,
      },
    ]

    const summary = generateSummary(results)

    assert.strictEqual(summary.bySeverity.critical, 1)
    assert.strictEqual(summary.bySeverity.serious, 2)
    assert.strictEqual(summary.totalViolations, 3)
  })

  it('should identify top issues', () => {
    const results: ScanResult[] = [
      {
        url: 'test',
        timestamp: new Date().toISOString(),
        violations: [
          {
            id: 'image-alt',
            impact: 'critical',
            description: '',
            help: 'Images need alt',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
          {
            id: 'image-alt',
            impact: 'critical',
            description: '',
            help: 'Images need alt',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
          {
            id: 'button-name',
            impact: 'critical',
            description: '',
            help: 'Buttons need name',
            helpUrl: '',
            tags: [],
            nodes: [],
          },
        ],
        passes: 0,
        incomplete: 0,
      },
    ]

    const summary = generateSummary(results)

    assert.ok(summary.topIssues.length > 0)
    assert.strictEqual(summary.topIssues[0].id, 'image-alt')
    assert.strictEqual(summary.topIssues[0].count, 2)
  })
})

describe('findHtmlFiles', () => {
  it('should find HTML files in test-fixtures', async () => {
    const files = await findHtmlFiles(resolve(process.cwd(), 'test-fixtures'))

    assert.ok(files.length >= 2, 'Should find at least 2 HTML files')
    assert.ok(files.some((f) => f.includes('bad-a11y.html')))
    assert.ok(files.some((f) => f.includes('good-a11y.html')))
  })

  it('should ignore node_modules', async () => {
    const files = await findHtmlFiles(process.cwd())

    const inNodeModules = files.filter((f) => f.includes('node_modules'))
    assert.strictEqual(inNodeModules.length, 0, 'Should not include node_modules')
  })
})

describe('createReport', () => {
  it('should create valid report structure', () => {
    const results: ScanResult[] = [
      {
        url: 'test.html',
        file: 'test.html',
        timestamp: new Date().toISOString(),
        violations: [],
        passes: 10,
        incomplete: 0,
      },
    ]

    const report = createReport(results)

    assert.ok(report.version)
    assert.ok(report.scanDate)
    assert.strictEqual(report.totalFiles, 1)
    assert.ok(report.summary)
    assert.strictEqual(report.summary.score, 100)
  })
})
