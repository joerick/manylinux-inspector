import { expect, test as base } from '@playwright/test'

export { expect }
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    // Serve only the app and explicitly mocked requests, including on a shared PR URL.
    await page.route('https://**', route => route.abort())
    await use(page)
    expect(errors).toEqual([])
  },
})
