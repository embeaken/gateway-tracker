import { expect, test } from '@playwright/test'

async function expectNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))

  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
}

// A 1×1 JPEG, so camera tiles render without reaching EarthCam
const PIXEL = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
)

// The browser's clock is frozen here, so nothing depends on the day the tests
// run. New York is on EDT (UTC−4) for weeks either side of it.
const NOW = '2026-10-01T16:30:00.000Z'

test.describe('dashboard smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW))
    await page.route('**/api/cams', (route) =>
      route.fulfill({
        json: {
          fetchedAt: NOW,
          sites: [
            {
              projectId: 'hudson-county-shaft',
              views: [
                { frame: '/api/cam-frame/resource6/test1', takenAt: NOW, camera: 'camera', ref: 'r1', since: '2026-01-01T12:00:00.000Z' },
                { frame: '/api/cam-frame/resource6/test2', takenAt: NOW, camera: 'camera', ref: 'r2', since: '2026-01-01T12:00:00.000Z' },
              ],
              panoramas: ['camera'],
            },
            {
              projectId: 'hudson-yards',
              views: [{ frame: '/api/cam-frame/resource6/test3', takenAt: NOW, camera: 'camera', ref: 'r3', since: '2026-01-01T12:00:00.000Z' }],
              panoramas: ['camera'],
            },
          ],
        },
      }),
    )
    await page.route('**/api/cam-frame/**', (route) => route.fulfill({ body: PIXEL, contentType: 'image/jpeg' }))
    // GDC photos go through hudson.tube's Image CDN; keep the tests off the network.
    await page.route('**/.netlify/images**', (route) => route.fulfill({ body: PIXEL, contentType: 'image/jpeg' }))
    await page.route('https://share.earthcam.net/**', (route) => route.fulfill({ body: '<html></html>', contentType: 'text/html' }))
    // The explainer's video: a real player can take focus, and then it gets the key presses
    await page.route('https://www.youtube.com/**', (route) => route.fulfill({ body: '<html></html>', contentType: 'text/html' }))

    await page.goto('/')
    await page.addStyleTag({
      content: `
        vite-plugin-vue-devtools,
        [data-vue-devtools],
        #vue-devtools-container,
        #__vue-devtools-container__,
        .vue-devtools__anchor {
          display: none !important;
        }
      `,
    })
  })

  test('renders the dashboard', async ({ page }, testInfo) => {
    await expect(page.getByRole('link', { name: 'hudson.tube home' })).toBeVisible()
    await expect(page.locator('.route-card')).toBeVisible()
    await expect(page.getByText('About this graphic')).toBeVisible()
    const pan = page.locator('#route .pan')
    const hint = page.locator('#route .pan-hint')
    if (testInfo.project.name === 'mobile') {
      // Phones: the side view pans, starting at the portal, and the hint fades
      // (without moving anything) once it has been panned
      await expect(page.locator('#route .flabel', { hasText: 'Tunnel Portal' })).toBeInViewport()
      await expect(hint).toBeVisible()
      const below = (await page.locator('.tbms').boundingBox())!.y
      await pan.evaluate((el) => el.scrollBy(300, 0))
      await expect(hint).toHaveCSS('opacity', '0')
      expect((await page.locator('.tbms').boundingBox())!.y).toBe(below)
    } else {
      await expect(hint).toHaveCount(0)
    }
    await expect(page.locator('.tbm-card')).toHaveCount(2)
    await expect(page.getByRole('heading', { name: 'Construction cameras' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Construction packages' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Financing' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Upcoming milestones' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Updates from the GDC/i })).toBeVisible()

    // One tile per project, even when a site has several views
        await expect(page.locator('.cam-tile')).toHaveCount(5)

    await expectNoHorizontalOverflow(page)
    await page.locator('#app').screenshot({ path: testInfo.outputPath('dashboard-light.png') })
  })

  test('fits the whole route map from tablet width up', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'tablet', 'Checks the narrowest tablet width')
    // Not every mouse scrolls sideways, so tablets and narrow windows don't pan
    await page.setViewportSize({ width: 768, height: 900 })
    const pan = page.locator('#route .pan')
    await expect.poll(() => pan.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(page.locator('#route .pan-hint')).toHaveCount(0)
  })

  test('supports core interactions', async ({ page }, testInfo) => {
    // The explainer drawer opens from the header and closes with Escape.
    await expect(page.getByRole('dialog', { name: 'What is this?' })).toHaveCount(0)
    const explainerBtn = page.getByRole('button', { name: /What is this/i })
    await explainerBtn.click()
    await expect(page.getByRole('dialog', { name: 'What is this?' })).toBeVisible()
    // Focus stays in the drawer, then returns to the button.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !document.getElementById('app')?.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'What is this?' })).toHaveCount(0)
    await expect(explainerBtn).toBeFocused()

    // Route map sites highlight on hover
    const hit = page.locator('#route .hit:visible').first()
    if (await hit.count()) {
      await hit.hover()
      await expect(page.locator('.flabel--hover, .glow--on').first()).toBeAttached()
    }

    // A camera tile opens the live player, and Escape closes it.
    const tile = page.getByRole('button', { name: 'Open live camera: Hudson County Access Shaft' })
    await tile.click()
    await expect(page.getByRole('dialog', { name: /Hudson County Access Shaft live camera/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(tile).toBeFocused()

    await page.getByRole('button', { name: /Switch to dark mode/i }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expectNoHorizontalOverflow(page)
    await page.locator('#app').screenshot({ path: testInfo.outputPath('dashboard-dark.png') })
  })

  test('browses the camera archive', async ({ page }, testInfo) => {
    const asked: string[] = []
    await page.route('**/api/cam-archive/**', (route) => {
      const url = new URL(route.request().url())
      asked.push(url.pathname + url.search)
      const date = url.searchParams.get('date')
      route.fulfill({
        json: {
          frames: ['09:00', '12:00', '15:00'].map((t, i) => ({
            frame: `/api/cam-frame/resource6/${date}-${i}`,
            takenAt: `${date}T${t}:00.000-04:00`, // EDT, see NOW
          })),
        },
      })
    })

    // The dashboard links to the archive
    await page.getByRole('link', { name: /See all/ }).click()
    await expect(page).toHaveURL(/\/cameras$/)
    await expect(page.getByRole('region', { name: 'Hudson County Access Shaft archive' })).toBeVisible()
    await expect(page).toHaveTitle(/Construction cameras/)

    // Every site is on the page
    await expect(page.locator('section.viewer-card')).toHaveCount(5)

    // Panoramas are tabs next to the views, and are browsed by date
    await page.route('**/api/cam-panoramas/**', (route) =>
      route.fulfill({
        json: {
          frames: ['2026-08-10', '2026-09-13', '2026-09-29'].map((d, i) => ({
            frame: `/api/cam-frame/resource6/pano-${i}`,
            takenAt: `${d}T17:00:00.000Z`,
          })),
        },
      }),
    )
    const pano = page.locator('#hudson-county-shaft')
    await pano.scrollIntoViewIfNeeded()
    await pano.getByRole('button', { name: 'Panorama' }).click()
    await expect(pano.locator('.control-label b')).toHaveText('September 29, 2026')
    await pano.getByRole('button', { name: 'Earlier panorama' }).click()
    await expect(pano.locator('.control-label b')).toHaveText('September 13, 2026')
    await pano.getByRole('button', { name: 'August 10, 2026' }).click()
    await expect(pano.locator('.control-label b')).toHaveText('August 10, 2026')
    await pano.getByRole('button', { name: 'Latest' }).click()
    await expect(pano.locator('.control-label b')).toHaveText('September 29, 2026')
    await expect(pano.getByRole('button', { name: 'Previous day' })).toHaveCount(0)

    // A site with one view and a panorama still gets a tab to get back to the camera
    const yards = page.locator('#hudson-yards')
    await yards.scrollIntoViewIfNeeded()
    await expect(yards.getByRole('button', { name: 'Camera' })).toHaveAttribute('aria-pressed', 'true')
    await yards.getByRole('button', { name: 'Panorama' }).click()
    await expect(yards.locator('.control-label b')).toHaveText('September 29, 2026')
    await yards.getByRole('button', { name: 'Camera' }).click()
    await expect(yards.getByRole('button', { name: 'Previous day' })).toBeVisible()

    // A site with two views: pick one, step a day back, an earlier photo
    const card = page.locator('#hudson-county-shaft')
    await card.scrollIntoViewIfNeeded()
    await card.getByRole('button', { name: 'View 2' }).click()
    await expect(card.locator('.stage img').last()).toBeVisible()
    await card.getByRole('button', { name: 'Previous day' }).click()
    await expect.poll(() => asked.some((u) => u.includes('ref=r2') && u.includes('date='))).toBe(true)
    await card.getByRole('button', { name: 'Earlier photo' }).click()
    await expect(card.locator('.control-label b')).toContainText('12:00 PM')

    if (testInfo.project.name === 'mobile') {
      // Upright, the stage is taller than wide and the photo is dragged sideways;
      // the hint goes once it has been
      const s = (await card.locator('.stage').boundingBox())!
      expect(s.height).toBeGreaterThan(s.width)
      await expect(card.locator('.pan-hint')).toBeVisible()
      const before = (await card.locator('.pan').getAttribute('style'))!
      await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2)
      await page.mouse.down()
      await page.mouse.move(s.x + s.width / 2 - 80, s.y + s.height / 2, { steps: 4 })
      await page.mouse.up()
      await expect(card.locator('.pan')).not.toHaveAttribute('style', before)
      await expect(card.locator('.pan-hint')).toHaveCount(0)

      // Sideways, it's back to the photo's shape, at full width
      await page.setViewportSize({ width: 750, height: 342 })
      await expect.poll(async () => (await card.locator('.stage').boundingBox())!.width).toBeGreaterThan(600)
      const cardBox = (await card.boundingBox())!
      const wide = (await card.locator('.stage').boundingBox())!
      expect(wide.width).toBeGreaterThan(cardBox.width - 30)
      expect(wide.width / wide.height).toBeCloseTo(16 / 9, 1)
      await page.setViewportSize({ width: 390, height: 844 })
    }

    // Scrolling over the photo zooms in around the pointer; double click resets
    const stage = card.locator('.stage')
    // A double click at 100% nudges in to 1.4×, another resets
    await stage.dblclick()
    await expect(card.locator('.zoom-badge')).toContainText('1.4×')
    await stage.dblclick()
    await expect(card.locator('.zoom-badge')).toHaveCount(0)
    const box = (await stage.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -400)
    await expect(card.locator('.zoom-badge')).toBeVisible()
    // Zoomed in, a larger size is requested (half, then full once enlarged past 1920px)
    await expect(card.locator('.stage img').last()).toHaveAttribute('src', /size=(half|full)/)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20)
    await page.mouse.up()
    await stage.dblclick()
    await expect(card.locator('.zoom-badge')).toHaveCount(0)

    // One slider covers days and times: "Today" jumps to the latest photo, and
    // stepping back past the first photo of a day lands on the last of the day before
    const label = card.locator('.control-label b')
    await card.getByRole('button', { name: 'Today' }).click()
    await expect(card.getByRole('button', { name: 'Next day' })).toBeDisabled()
    await expect(card.locator('.control-label b')).toContainText('3:00 PM')
    const todayLabel = await label.textContent()
    for (let i = 0; i < 3; i++) await card.getByRole('button', { name: 'Earlier photo' }).click()
    await expect(label).not.toHaveText(todayLabel!)
    await expect(card.locator('.control-label b')).toContainText('3:00 PM')
    // The day buttons keep the time of day
    await card.getByRole('button', { name: 'Earlier photo' }).click()
    const time = (await label.textContent())!.split(' · ')[1]
    await card.getByRole('button', { name: 'Next day' }).click()
    await expect(label).toContainText(time)
    await expect(card.getByRole('link', { name: /EarthCam/ })).toHaveAttribute('href', /earthcam\.net/)

    // Old per-site links and unknown paths
    await page.goto('/cameras/river')
    await expect(page).toHaveURL(/\/cameras#river$/)
    await expectNoHorizontalOverflow(page)
  })
})
