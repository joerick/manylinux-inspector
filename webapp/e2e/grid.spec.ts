import { test, expect } from './browser'

test('each PyPy 3.12 ABI keeps its own pip row', async ({ page }) => {
  await page.goto('/#/?q=manylinux_2_28:2026.12.11-1')
  const headings = page.locator('tbody tr.parent').filter({ hasText: 'PyPy 3.12' })
  await expect(headings.locator('.variant')).toHaveText(['pp80', 'pp81'])
  for (let i = 0; i < 2; i++) {
    await headings.nth(i).click()
    const rows = await page.locator('tbody tr:not(.hidden) td:first-child').allTextContents()
    const pip = rows.indexOf('pip')
    expect(pip).toBeGreaterThan(-1)
    const section = rows.slice(0, pip).reverse().find(label => label.startsWith('PyPy'))
    expect(section).toBe(['PyPy 3.12 pp80', 'PyPy 3.12 pp81'][i])
    await headings.nth(i).click()
  }
})

const image = 'manylinux_2_28:2026.12.11-1'

test('latest grid, search, reload and clear', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('textbox')
  const links = page.locator('thead a')
  await expect(links.filter({ hasText: 'manylinux_2_28:' }).first()).toBeVisible()
  await expect(links.filter({ hasText: 'musllinux_1_2:' }).first()).toBeVisible()
  await search.fill('nonexistent')
  await expect(links).toHaveCount(0)
  await search.fill(image.toUpperCase())
  await expect(links).toHaveCount(1)
  await expect(links).toHaveAttribute('href', '#/manylinux_2_28/2026.12.11-1')
  await page.reload()
  await expect(search).toHaveValue(image.toUpperCase())
  await expect(links).toHaveCount(1)
  await search.clear()
  await expect(links.nth(1)).toBeVisible()
})

test('comma-separated searches tolerate spaces and empty terms', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('textbox').fill(image + ', manylinux_2_28:2026.12.09-1,')
  await expect(page.locator('thead a')).toHaveText([
    /manylinux_2_28:\s*2026.12.11-1/, /manylinux_2_28:\s*2026.12.09-1/,
  ])
})

test('show more appends a page without duplicating versions', async ({ page }) => {
  await page.goto('/#/?q=all')
  const links = page.locator('thead a')
  await expect(links).toHaveCount(50)
  await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible()
  const first = await links.first().getAttribute('href')
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(links).toHaveCount(100)
  const urls = await links.evaluateAll(elements => elements.map(el => el.getAttribute('href')))
  expect(urls[0]).toBe(first)
  expect(new Set(urls).size).toBe(100)
})

test('expand OS, tool and interpreter sections and toggle extra packages', async ({ page }) => {
  await page.goto('/#/?q=' + image)
  const label = (name: string) => page.locator('tbody tr:not(.hidden) td:first-child').getByText(name, { exact: true })
  await label('OS').click()
  await expect(label('libc')).toBeVisible()
  await label('Global Tools').click()
  await expect(page.getByRole('row').filter({ hasText: 'gcc' })).toContainText('14.2.1')
  await label('CPython 3.10').click()
  await expect(label('pip')).toBeVisible()
  await expect(label('packaging')).toHaveCount(0)
  await label('more').click()
  await expect(label('packaging')).toBeVisible()
  await label('less').click()
  await expect(label('packaging')).toHaveCount(0)
  await label('CPython 3.10').click()
  await expect(label('pip')).toHaveCount(0)
  await expect(label('gcc')).toBeVisible()
})

test('a failed report identifies the affected column and leaves its neighbour usable', async ({ page }) => {
  await page.route('**/*manylinux_2_28_2026.12.11-1*.json', route =>
    route.fulfill({ status: 503, body: 'report storage offline' }))
  await page.goto('/#/?q=' + image + ',manylinux_2_28:2026.12.09-1')
  await expect(page.getByRole('alert')).toContainText('report storage offline')
  await expect(page.getByText('Global Tools')).toBeVisible()
})
