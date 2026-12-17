import { expect, test } from '@playwright/test'
import { collectPageErrors } from './helpers'

const HINT = 'zq_signed_in'

// Words a reader without JavaScript gets: no scripts, styles or templates.
function visibleWords(html: string) {
  const text = html
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  return text.split(/\s+/).filter(Boolean).length
}

test.describe('home page server HTML', () => {
  test('signed out / carries the landing page without JavaScript', async ({ request }) => {
    const response = await request.get('/')
    expect(response.status()).toBe(200)
    const html = await response.text()
    expect(html).toMatch(/<h1[^>]*id="hero-heading"/)
    expect(html).toContain('Six AI specialists.')
    expect(visibleWords(html)).toBeGreaterThan(200)
    expect(html).toMatch(/rel="canonical" href="https:\/\/zqai\.vanshajpoonia\.com\/?"/)
    expect(html).not.toContain('noindex')
    // Count script tags: the page data repeats the type string once more.
    expect(html.match(/<script type="application\/ld\+json"/g)).toHaveLength(1)
  })

  test('signed in / keeps the workspace HTML', async ({ request }) => {
    const html = await (await request.get('/', { headers: { cookie: `${HINT}=1` } })).text()
    expect(html).not.toContain('hero-heading')
  })

  test('/welcome is never its own address', async ({ request }) => {
    const response = await request.get('/welcome?x=1', { maxRedirects: 0 })
    expect(response.status()).toBe(308)
    expect(response.headers()['location']).toMatch(/\/\?x=1$/)
  })
})

test.describe('home page in the browser', () => {
  test('signed out visitors get the landing with no errors', async ({ page }) => {
    const errors = collectPageErrors(page)
    const paths: string[] = []
    page.on('request', (request) => paths.push(new URL(request.url()).pathname))
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: /Six AI specialists/ })).toBeVisible()
    await page.waitForLoadState('load')
    await expect(page).toHaveURL('/')
    expect(paths).not.toContain('/welcome')
    expect(errors).toEqual([])
  })

  test('a link to / from a public page shows the landing', async ({ page }) => {
    const errors = collectPageErrors(page)
    await page.goto('/nova')
    await page.locator('a[href="/"]').first().click()
    await expect(page.getByRole('heading', { level: 1, name: /Six AI specialists/ })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('a browser with the hint never shows the landing while the session loads', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: HINT, value: '1', url: baseURL! }])
    // Hold the session check open: this is the window where a flash would happen.
    await page.route('**/api/auth/session', () => {})
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.getElementById('hero-heading')) {
          (window as Window & { sawLanding?: boolean }).sawLanding = true
        }
      }).observe(document, { childList: true, subtree: true })
    })
    await page.goto('/')
    await expect(page.getByText('Restoring your workspace')).toBeVisible()
    expect(await page.evaluate(() => (window as Window & { sawLanding?: boolean }).sawLanding === true)).toBe(false)
  })
})
