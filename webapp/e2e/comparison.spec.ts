import { test, expect } from './browser'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { comparePins, parsePins } from '../src/model/comparison'

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name + '.cfg'), 'utf8')
const base = fixture('base')
const head = fixture('head')

test('strict parser skips PyPy and diagnoses old and duplicate pins', () => {
  expect(parsePins(head, 'head').get('manylinux2014')?.has('pypy_x86_64')).toBe(false)
  expect(() => parsePins('[x86_64]\nfoo = image:tag', 'abc')).toThrow(/abc, line 2.*digest.*\nfoo = image:tag/)
  expect(() => parsePins(head + '\n[x86_64]', 'head')).toThrow(/Duplicate/)
})

test('group complete pairs, preserve partial coverage, and prefer matching aliases', async () => {
  const arches = ['a', 'b', 'c', 'd', 'e']
  const index: Record<string, string[]> = {}
  function pins(digit: string) {
    return parsePins(arches.map(arch => {
      const ref = 'quay.io/pypa/example_' + arch + '@sha256:' + digit.repeat(64)
      if (arch !== 'd') index[ref] = ['2026.12.01-2', '2026.12.01-10']
      return `[${arch}]\nfamily = ${ref} # 2026.12.01-${digit}`
    }).join('\n'), digit)
  }
  const old = pins('1')
  const next = pins('2')
  next.get('family')!.set('e', old.get('family')!.get('e')!)
  const result = await comparePins(old, next, index, async (_, tag, arch) => ({
    name: 'family', tag, fields: [{ id: 'gcc', label: 'gcc', value: arch === 'c' ? null : tag }]
  }))
  const [column] = result.columns
  expect(column.incomplete).toBe(true)
  expect(column.warnings.join(' ')).toContain('Unchanged pins · e')
  expect(column.cells.get('gcc')).toEqual([
    { archs: ['a','b'], before: '2026.12.01-10', after: '2026.12.01-2' },
    { archs: ['c'], before: null, after: null }
  ])
})

test('review PR 3078 from captured pins, refresh failure, detail and history', async ({ page }) => {
  let requests = 0
  await page.route('https://api.github.com/**', route => {
    const url = route.request().url()
    if (url.endsWith('/pulls/3078')) {
      requests++
      if (requests === 2) return route.fulfill({ status: 403, body: 'rate limit exceeded' })
      return route.fulfill({ json: { title: 'Update dependencies', base: { sha: 'tip' }, head: { sha: 'head' } } })
    }
    expect(url).toContain('compare/tip...head')
    return route.fulfill({ json: { merge_base_commit: { sha: 'base' } } })
  })
  await page.route('https://raw.githubusercontent.com/**', route => {
    const sha = route.request().url().split('/')[5]
    return route.fulfill({ body: fixture(sha) })
  })
  await page.goto('/')
  const input = page.getByRole('textbox')
  await input.fill('manylinux2014')
  await input.evaluate(element => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'https://github.com/pypa/cibuildwheel/pull/3078/files#diff')
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  await expect(page.getByText('Load', { exact: true })).toBeVisible()
  expect(requests).toBe(0)
  await input.press('Enter')
  await expect(page).toHaveURL(/cibwpr=3078/)
  await expect(page.locator('thead th')).toHaveCount(8)
  await expect(page.locator('details')).toHaveCount(0)
  await expect(page.locator('.new').first()).toBeVisible()
  // musllinux has uv on only a subset of architectures in both revisions.
  const uv = page.locator('tbody tr').filter({ has: page.getByText('uv', { exact: true }) })
  const musl = uv.locator('td').filter({ hasText: 'armv7l' })
  await expect(musl).toContainText('x86_64')
  await expect(musl).not.toContainText(/ppc64le|s390x|—/)
  const rows = await page.locator('tbody tr:visible').count()
  await expect(page.getByLabel('Changes only')).toBeChecked()
  await page.getByLabel('Changes only').uncheck()
  expect(await page.locator('tbody tr:visible').count()).toBeGreaterThan(rows)
  await input.fill('3095')
  await expect(page).toHaveURL(/cibwpr=3078/)
  await expect(page.getByText('#3078 Update dependencies')).toBeVisible()
  expect(requests).toBe(1)
  await page.getByText('Refresh').click()
  await expect(page.getByRole('alert')).toContainText('rate limit exceeded')
  await expect(input).toHaveValue('3095')
  await expect(page.getByLabel('Changes only')).not.toBeChecked()
  await page.locator('thead a').first().click()
  await expect(page.getByText(/sha256:/).first()).toBeVisible()
  await page.goBack()
  await expect(page.locator('thead th')).toHaveCount(8)
  await page.getByLabel('Search mode').selectOption('query')
  await expect(page).not.toHaveURL(/cibwpr/)
  await expect(page.locator('thead a').first()).toBeVisible()
})

test('comment-only change warns without looking up reports', async () => {
  const result = await comparePins(parsePins(base, 'old'), parsePins(base.replace('2026.11.21-1', '2026.11.21-2'), 'new'),
    {}, async () => { throw new Error('unexpected lookup') })
  expect(result.columns).toEqual([])
  expect(result.warnings).toHaveLength(1)
})

test('explicit mode accepts bare numbers and reports an empty comparison', async ({ page }) => {
  await page.route('https://api.github.com/**', route => route.fulfill({
    json: { title: 'Docs', base: { sha: 'tip' }, head: { sha: 'head' }, merge_base_commit: { sha: 'base' } }
  }))
  await page.route('https://raw.githubusercontent.com/**', route => route.fulfill({ body: base }))
  await page.goto('/')
  await page.getByLabel('Search mode').selectOption('pr')
  await page.getByRole('textbox').fill('#1234')
  await page.getByRole('button', { name: 'Load' }).click()
  await expect(page.getByText('No image pin changes')).toBeVisible()
  await expect(page).toHaveURL(/cibwpr=1234/)
})

test('invalid links stay local and a failed submission can be retried', async ({ page }) => {
  let requests = 0
  await page.route('https://api.github.com/**', route => {
    requests++
    return route.fulfill({ status: 404, body: 'Pull request not found' })
  })
  await page.goto('/#/?cibwpr=invalid')
  await expect(page.getByRole('alert')).toContainText('positive')
  const input = page.getByRole('textbox')
  await input.fill('https://github.com/pypa/manylinux/pull/1')
  await input.press('Enter')
  await expect(page.getByText(/Enter a pypa/)).toBeVisible()
  expect(requests).toBe(0)
  await input.fill('#123')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Pull request not found')
  await page.getByRole('button', { name: 'Load' }).click()
  await expect.poll(() => requests).toBe(2)
  await expect(page.getByRole('alert')).toContainText('404')
})

test('shared PR links explain missing inspection coverage and malformed pins', async ({ page }) => {
  const missing = 'sha256:' + '0'.repeat(64)
  await page.route('https://api.github.com/**', route => route.fulfill({
    json: { title: 'Update images', base: { sha: 'tip' }, head: { sha: 'head' }, merge_base_commit: { sha: 'base' } }
  }))
  let pins = head.replace(/sha256:[a-f0-9]{64}/, missing)
  await page.route('https://raw.githubusercontent.com/**', route =>
    route.fulfill({ body: route.request().url().includes('/head/') ? pins : base }))
  await page.goto('/#/?cibwpr=123')
  await expect(page.getByRole('textbox')).toHaveValue('https://github.com/pypa/cibuildwheel/pull/123')
  await page.getByText(/Partial coverage/).click()
  const warning = page.locator('details[open]')
  await expect(warning).toContainText('x86_64 after unavailable')
  await expect(warning).toContainText(missing)
  await expect(page.locator('.new').first()).toBeVisible()
  pins = '[x86_64]\nbad pin'
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByRole('alert')).toContainText('head, line 2')
  await expect(page.getByRole('alert')).toContainText('bad pin')
  await expect(page.locator('.new').first()).toBeVisible()
})
