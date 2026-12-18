import { createHash, createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = 'http://localhost:4100/v1';

/** Sign a Telegram Login payload with the mock bot token used in E2E (never a real token). */
function telegramLogin(id: number) {
  const data: Record<string, string | number> = {
    id,
    username: `e2e${id}`,
    auth_date: Math.floor(Date.now() / 1000),
  };
  const check = Object.keys(data)
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join('\n');
  const secret = createHash('sha256').update('000000:mock').digest();
  return { ...data, hash: createHmac('sha256', secret).update(check).digest('hex') };
}

test('AC-1.1 public page renders links, products and ₸ prices', async ({ page }) => {
  await page.goto('/@demo?utm_source=e2e');
  await expect(page.getByRole('heading', { name: 'Aru Shop' })).toBeVisible();
  await expect(page.getByText('2 490 ₸')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'links' }).getByRole('link', { name: 'Instagram' }),
  ).toBeVisible();
  // growth-loop badge: rendered in both layouts (one is CSS-hidden), so assert the visible one
  await expect(page.getByText('Silteme арқылы жасалған').filter({ visible: true })).toBeVisible();
});

test('AC-1.4 unknown handle shows a 404 page', async ({ page }) => {
  const res = await page.goto('/@no_such_shop');
  expect(res?.status()).toBe(404);
  await expect(page.getByText('404')).toBeVisible();
});

const CREATE_CTA = 'Өз бетіңді жаса · Создать свою страницу';

test('AC-10.1–10.5 404 page offers a primary "Create your page" CTA to /login', async ({ page }) => {
  // Valid handle shape (^[a-z0-9_.]{3,30}$) so we hit "no such creator", not the 422 validation path.
  const handle = `nosuch_${Math.random().toString(36).slice(2, 10)}`;
  const apiRequests: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin === new URL(API).origin) apiRequests.push(r.url());
  });

  const res = await page.goto(`/@${handle}`);
  expect(res?.status()).toBe(404); // AC-10.1
  await expect(page.getByRole('heading', { name: 'Бет табылмады' })).toBeVisible();

  const cta = page.getByRole('link', { name: CREATE_CTA });
  const home = page.getByRole('link', { name: 'Silteme', exact: true });
  await expect(cta).toBeVisible(); // AC-10.2
  await expect(cta).toHaveAttribute('href', '/login');

  // AC-10.4: CTA is primary, «Silteme» stays outline → /, CTA first in DOM/tab order.
  await expect(cta).toHaveAttribute('data-variant', 'primary');
  await expect(home).toBeVisible();
  await expect(home).toHaveAttribute('data-variant', 'outline');
  await expect(home).toHaveAttribute('href', '/');
  const order = await page
    .locator('main a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('data-variant')));
  expect(order).toEqual(['primary', 'outline']);

  // AC-10.5: bilingual label (Kazakh-only letter + Cyrillic Russian part), no browser call to the API.
  const [kk, ru] = CREATE_CTA.split(' · ');
  expect(kk).toMatch(/[әғқңөұүһі]/);
  expect(ru).toMatch(/^[А-Яа-яЁё ]+$/);
  await page.waitForLoadState('networkidle');
  expect(apiRequests).toEqual([]);

  // AC-10.3: clicking opens the login page.
  await cta.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 1, name: /Silteme/ })).toBeVisible(); // LoginCard title
});

test('AC-10.1 non-handle 404 also shows the "Create your page" CTA', async ({ page }) => {
  const res = await page.goto('/definitely-not-a-route');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('link', { name: CREATE_CTA })).toHaveAttribute('href', '/login');
});

test('core flow: book a slot → Kaspi steps → "I paid" via WhatsApp → awaiting seller', async ({
  page,
  context,
}) => {
  // The receipt button opens wa.me; keep E2E hermetic by answering it locally.
  await context.route('https://wa.me/**', (r) => r.fulfill({ status: 200, body: 'wa' }));
  await page.goto('/@demo');
  await page.waitForLoadState('networkidle'); // hydrated (beacon fired) before interacting
  await page.getByRole('button', { name: 'Жазылу' }).click();

  // validation is shown in Kazakh before anything is sent
  await page.getByRole('button', { name: 'Тапсырыс беру' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Атыңызды жазыңыз' })).toBeVisible();

  const slot = page.getByTestId('slot').first();
  await expect(slot).toBeVisible();
  await slot.click();
  await page.locator('input[name=name]').fill('E2E Buyer');
  await page.locator('input[name=phone]').fill('8 701 123 45 67');
  await expect(page.locator('input[name=phone]')).toHaveValue('+7 (701) 123-45-67');
  await page.getByRole('button', { name: 'Тапсырыс беру' }).click();

  await expect(page).toHaveURL(/\/o\//);
  await expect(page.getByTestId('reference')).toHaveText(/^SLT-/);
  await page.screenshot({ path: 'test-results/kaspi-instructions.png', fullPage: true });
  const wa = page.getByRole('link', { name: /WhatsApp/ });
  await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+\?text=.*SLT-/);
  const popup = context.waitForEvent('page');
  await wa.click();
  await (await popup).close();
  await expect(page.getByTestId('order-status')).toHaveText('Сатушы төлемді тексеруде');
});

test('AC-1.3 a creator edit is visible on the public page within 5 s', async ({ page, request }) => {
  const login = await request.post(`${API}/auth/telegram`, {
    data: telegramLogin(900_000 + Math.floor(Math.random() * 99_999)),
  });
  const { access_token } = await login.json();
  const headers = { Authorization: `Bearer ${access_token}` };
  const handle = `e2e_${Date.now().toString(36)}`;
  await request.patch(`${API}/me/page`, { headers, data: { handle, title: 'Before', published: true } });
  await page.goto(`/@${handle}`);
  await expect(page.getByRole('heading', { name: 'Before' })).toBeVisible();
  await request.patch(`${API}/me/page`, { headers, data: { title: 'After' } });
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'After' })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 5000 });
});
