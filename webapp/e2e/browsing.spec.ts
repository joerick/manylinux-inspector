import { test, expect } from './browser'

test('browse a standard from its latest card through version history to the grid', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'About' })).toHaveAttribute('href',
    'https://github.com/joerick/manylinux-inspector#readme')
  await page.getByRole('link', { name: /Standards/ }).click()
  const family = page.locator('.standard').filter({ has: page.getByRole('heading', { name: 'manylinux_2_28' }) })
  const card = family.locator('.version-card').first()
  await expect(card).toContainText('latest')
  await expect(card).toContainText('x86_64')
  const tag = await card.getByRole('link').innerText()
  await card.getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'manylinux_2_28:' + tag })).toBeVisible()
  await page.getByRole('link', { name: 'manylinux_2_28', exact: true }).click()
  await expect(page.getByRole('link', { name: tag, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '2026.12.09-1' })).toBeVisible()
  await page.getByRole('link', { name: /View in grid/ }).click()
  await expect(page.getByRole('textbox')).toHaveValue('manylinux_2_28')
  await expect(page.locator('thead a').first()).toContainText('manylinux_2_28:')
})

test('every listed standard opens a populated version history', async ({ page }) => {
  await page.goto('/#/standards')
  await expect(page.getByRole('heading', { name: 'musllinux_1_2' })).toBeVisible()
  const names = await page.locator('h2 a').allTextContents()
  for (const name of names) {
    await page.getByRole('heading', { name, exact: true }).getByRole('link').click()
    await expect(page.locator('h2'), name).toHaveText(name)
    await expect(page.locator('.version-card a').first()).toBeVisible()
    await page.goBack()
  }
})

test('image detail includes digests, Python tools and architecture-specific command logs', async ({ page }) => {
  await page.goto('/#/manylinux_2_28/2026.12.11-1')
  const image = page.getByRole('row').filter({ hasText: 'quay.io/pypa/manylinux_2_28_aarch64:' })
  await expect(image).toContainText(/sha256:[a-f0-9]{64}/)
  await expect(page.getByRole('heading', { name: 'OS', exact: true })).toBeVisible()
  await expect(page.getByText('gcc', { exact: true })).toBeVisible()
  const python = page.locator('.python-envs')
  await expect(python.getByRole('columnheader', { name: 'pip', exact: true })).toBeVisible()
  expect(await python.locator('thead th').allTextContents()).not.toContain('')
  await expect(python.getByRole('row').filter({ hasText: 'CPython 3.10' })).toContainText('/opt/python/cp310-cp310/bin/python')
  for (const arch of ['aarch64', 'x86_64']) {
    await page.getByRole('tab', { name: arch }).click()
    await expect(page.locator('.log-contents')).toContainText(`curl 7.61.1 (${arch}-redhat-linux-gnu)`)
  }
})

test('mobile navigation opens standards and returns to the grid', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = page.locator('.mobile-expand-button')
  await expect(page.getByRole('link', { name: /Standards/ })).toBeHidden()
  await menu.click()
  await page.getByRole('link', { name: /Standards/ }).click()
  await expect(page).toHaveURL(/#\/standards$/)
  await menu.click()
  await page.getByRole('link', { name: /Grid/ }).click()
  await expect(page.getByRole('textbox')).toBeVisible()
})

test('unknown URLs offer a way back to the grid', async ({ page }) => {
  for (const path of ['missing', 'manylinux2014/not-a-tag', 'too/many/segments']) {
    await page.goto('/#/' + path)
    await expect(page.getByRole('heading', { name: '404 Not found' })).toBeVisible()
    await page.getByRole('link', { name: 'Go to the home page' }).click()
    await expect(page.getByRole('textbox')).toBeVisible()
  }
})

test('an index failure surfaces the server message', async ({ page }) => {
  await page.route('**/index*.json', route => route.fulfill({ status: 502, body: 'index offline' }))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('index offline')
})

test('switching tags in the address bar changes the report as well as the title', async ({ page }) => {
  await page.goto('/#/manylinux_2_28/2026.12.09-1')
  const images = page.getByText(/^quay.io\/pypa\/manylinux_2_28_x86_64:/)
  await expect(images).toContainText('2026.12.09-1')
  await page.goto('/#/manylinux_2_28/2026.12.11-1')
  await expect(images).toContainText('2026.12.11-1')
  await page.goBack()
  await expect(images).toContainText('2026.12.09-1')
})
