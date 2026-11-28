import { test, expect } from '@playwright/test';
const password = 'A-secure-browser-password-2026';
async function registerAndVerify(page, email, name, role) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Account type').selectOption(role);
  await page.getByLabel('Department', { exact: true }).fill('Computer Science');
  if (role === 'student') await page.getByLabel('Student ID').fill('CS-BROWSER-001');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
  const { code } = await (await page.request.get('/__test/mail', { params: { email } })).json();
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Email verified');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
test('registered student verifies email, receives real admin approval, edits profile and resets password', async ({
  browser,
}) => {
  const ownerContext = await browser.newContext(),
    studentContext = await browser.newContext();
  const owner = await ownerContext.newPage(),
    student = await studentContext.newPage();
  try {
    await registerAndVerify(owner, 'owner@browser.test', 'Portal Owner', 'supervisor');
    await expect(owner.getByRole('button', { name: 'Administration', exact: true })).toBeVisible();
    await registerAndVerify(student, 'student@browser.test', 'Registered Student', 'student');
    await expect(
      student.getByRole('heading', { name: 'Your account is awaiting review.' }),
    ).toBeVisible();
    await owner.reload();
    await owner.getByRole('button', { name: 'Administration', exact: true }).click();
    const row = owner.getByRole('row').filter({ hasText: 'student@browser.test' });
    await row.getByRole('button', { name: 'Approve account', exact: true }).click();
    await expect(row).toContainText('Approved');
    await student.getByRole('button', { name: 'Check approval status' }).click();
    await expect(student.getByRole('heading', { name: 'Welcome back, Registered.' })).toBeVisible();
    await student.getByRole('button', { name: 'Profile', exact: true }).click();
    await student
      .getByLabel('Research interests / bio')
      .fill('Researching accessible academic systems.');
    await student.getByRole('button', { name: 'Save profile' }).click();
    await expect(student.getByRole('status')).toContainText('Profile updated');
    await student.getByRole('button', { name: 'Send password reset code' }).click();
    const { code } = await (
      await student.request.get('/__test/mail', {
        params: { email: 'student@browser.test', type: 'reset' },
      })
    ).json();
    await student.getByLabel('Email code', { exact: true }).fill(code);
    await student.getByLabel('New password', { exact: true }).fill('A-new-browser-password-2026');
    await student
      .getByLabel('Confirm new password', { exact: true })
      .fill('A-new-browser-password-2026');
    await student.getByRole('button', { name: 'Reset password and sign out' }).click();
    await expect(
      student.getByRole('heading', { name: 'Your research starts here.' }),
    ).toBeVisible();
    await student.getByLabel('Email address').fill('student@browser.test');
    await student.getByLabel('Password', { exact: true }).fill('A-new-browser-password-2026');
    await student.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(student.getByRole('heading', { name: 'Welcome back, Registered.' })).toBeVisible();
  } finally {
    await ownerContext.close();
    await studentContext.close();
  }
});

test('direct signup and recovery links work with an existing demo session', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Administration', exact: true })).toBeVisible();
  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible();
  await page.goto('/forgot-password');
  await expect(page.getByRole('heading', { name: 'Recover your account.' })).toBeVisible();
});
