import { randomBytes, createHash } from 'node:crypto';
import { hashPassword, verifyPassword } from './db.js';
import { AuthError } from './managed-auth.js';
const emailOf = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
const validPassword = (value) =>
  typeof value === 'string' && value.length >= 12 && value.length <= 128;
const text = (value, min, max) =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max;
export function mountAccountRoutes(
  app,
  db,
  { provider, ownerEmail, session, loginLimit, safe, audit },
) {
  const owner = emailOf(ownerEmail);
  function requireProvider() {
    if (!provider)
      throw new AuthError(
        'Registration is not configured. Please contact the portal administrator.',
        503,
        'REGISTRATION_UNAVAILABLE',
      );
  }
  async function throttle(req, email, operation, limit = 12) {
    const now = Date.now(),
      cutoff = now - 15 * 60000;
    const key = createHash('sha256')
      .update(`${operation}:${email || req.ip}`)
      .digest('hex');
    const counter = await db
      .prepare(
        `INSERT INTO auth_attempts(key,attempts,window_start) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_attempts.window_start<? THEN 1 ELSE auth_attempts.attempts+1 END,window_start=CASE WHEN auth_attempts.window_start<? THEN excluded.window_start ELSE auth_attempts.window_start END RETURNING attempts`,
      )
      .get(key, now, cutoff, cutoff);
    if (counter.attempts > limit)
      throw new AuthError('Too many attempts. Please wait 15 minutes.', 429, 'RATE_LIMITED');
    await db.prepare('DELETE FROM auth_attempts WHERE window_start<?').run(now - 24 * 3600000);
  }
  async function markVerified(email, subject) {
    const isOwner = !!owner && email === owner;
    await db.prepare('UPDATE users SET email_verified=1 WHERE email=? AND is_demo=0').run(email);
    if (subject)
      await db
        .prepare(
          'UPDATE users SET auth_subject=? WHERE email=? AND is_demo=0 AND auth_subject IS NULL',
        )
        .run(subject, email);
    if (isOwner)
      await db
        .prepare(
          "UPDATE users SET role='admin',approved=1,account_status='active' WHERE email=? AND is_demo=0",
        )
        .run(email);
    return db.prepare('SELECT * FROM users WHERE email=? AND is_demo=0').get(email);
  }
  app.post('/api/auth/register', loginLimit, async (req, res) => {
    requireProvider();
    const { name, password, role, department, student_identifier = '' } = req.body;
    const email = emailOf(req.body.email);
    if (
      !validEmail(email) ||
      email.endsWith('@demo.thesisflow.app') ||
      !text(name, 2, 100) ||
      !validPassword(password) ||
      !['student', 'supervisor'].includes(role) ||
      !text(department, 2, 100) ||
      (role === 'student' && !text(student_identifier, 2, 40))
    )
      throw new AuthError(
        'Enter your name, valid email, department, role, student ID (for students), and a password of 12–128 characters.',
      );
    await throttle(req, email, 'register', 5);
    await throttle(req, null, 'register-ip', 25);
    const existing = await db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (existing && (existing.email_verified || existing.is_demo || existing.auth_subject))
      throw new AuthError(
        'An account already exists. Sign in or reset your password.',
        409,
        'ACCOUNT_EXISTS',
      );
    const result = existing
      ? { lastInsertRowid: existing.id }
      : await db
          .prepare(
            "INSERT INTO users(name,email,password,role,approved,is_demo,email_verified,department,student_identifier,account_status) VALUES(?,?,?,?,0,0,0,?,?,'pending')",
          )
          .run(
            name.trim(),
            email,
            hashPassword(randomBytes(32).toString('hex')),
            role,
            department.trim(),
            role === 'student' ? student_identifier.trim().toUpperCase() : '',
          );
    try {
      const identity = await provider.register({ name: name.trim(), email, password });
      if (identity.user?.id)
        await db
          .prepare('UPDATE users SET auth_subject=? WHERE id=?')
          .run(identity.user.id, result.lastInsertRowid);
    } catch (error) {
      // Preserve the pending profile if the identity was already created or email delivery failed.
      // A verified sign-in can bind it later; a role never grants access before admin approval.
      if (error.code !== 'ACCOUNT_EXISTS') throw error;
      await provider.resend({ email });
    }
    res.status(201).json({
      email,
      requiresVerification: true,
      message:
        'Check your email for the verification code. Your account will then be reviewed by an administrator.',
    });
  });
  app.post('/api/auth/verify-email', loginLimit, async (req, res) => {
    requireProvider();
    const email = emailOf(req.body.email),
      code = req.body.code;
    if (!validEmail(email) || typeof code !== 'string' || !/^\d{6}$/.test(code))
      throw new AuthError('Enter your email and six-digit verification code.');
    await throttle(req, email, 'verify', 10);
    const result = await provider.verify({ email, code });
    const u = await markVerified(email, result.user?.id);
    res.json({
      verified: true,
      approved: !!u?.approved,
      message: u?.approved
        ? 'Email verified. You can now sign in.'
        : 'Email verified. Your account is awaiting administrator approval.',
    });
  });
  app.post('/api/auth/resend-verification', loginLimit, async (req, res) => {
    requireProvider();
    const email = emailOf(req.body.email);
    if (!validEmail(email)) throw new AuthError('Enter a valid email address.');
    await throttle(req, email, 'resend', 4);
    await throttle(req, null, 'mail-ip', 20);
    await provider.resend({ email });
    res.json({ message: 'If the account needs verification, a new code has been sent.' });
  });
  app.post('/api/auth/forgot-password', loginLimit, async (req, res) => {
    requireProvider();
    const email = emailOf(req.body.email);
    if (!validEmail(email)) throw new AuthError('Enter a valid email address.');
    await throttle(req, email, 'forgot', 4);
    await throttle(req, null, 'mail-ip', 20);
    await provider.forgot({ email });
    res.json({ message: 'If an account exists, a password reset code has been sent.' });
  });
  app.post('/api/auth/reset-password', loginLimit, async (req, res) => {
    requireProvider();
    const email = emailOf(req.body.email),
      { code, password } = req.body;
    if (
      !validEmail(email) ||
      typeof code !== 'string' ||
      !/^\d{6}$/.test(code) ||
      !validPassword(password)
    )
      throw new AuthError(
        'Enter your email, six-digit code, and a new password of 12–128 characters.',
      );
    await throttle(req, email, 'reset', 10);
    await provider.reset({ email, code, password });
    const u = await db.prepare('SELECT id FROM users WHERE email=? AND is_demo=0').get(email);
    if (u) await db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    res.json({ message: 'Password reset. Sign in with your new password.' });
  });
  app.post('/api/auth/login', loginLimit, async (req, res) => {
    const email = emailOf(req.body.email),
      { password } = req.body;
    if (!validEmail(email) || typeof password !== 'string' || password.length > 256)
      throw new AuthError('Email and password required.');
    await throttle(req, email, 'login', 30);
    let u = await db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!u) throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    if (u.is_demo) {
      if (!verifyPassword(password, u.password))
        throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
      if (!u.approved) throw new AuthError('Account awaiting approval.', 403, 'PENDING_APPROVAL');
    } else {
      requireProvider();
      const identity = await provider.login({ email, password });
      if (emailOf(identity.email) !== email || !identity.emailVerified)
        throw new AuthError('Email verification is required.', 403, 'EMAIL_NOT_VERIFIED');
      if (u.auth_subject && u.auth_subject !== identity.id)
        throw new AuthError('This identity does not match the registered account.', 403);
      u = await markVerified(email, identity.id);
    }
    if (['suspended', 'rejected'].includes(u.account_status))
      throw new AuthError(
        u.approval_note || 'Your account is not active. Please contact the administrator.',
        403,
        'ACCOUNT_INACTIVE',
      );
    await session(res, u);
  });
  return {
    mountProtected() {
      app.patch('/api/profile', async (req, res) => {
        const { name, department, bio = '' } = req.body;
        if (
          !text(name, 2, 100) ||
          !text(department, 2, 100) ||
          typeof bio !== 'string' ||
          bio.length > 1000
        )
          throw new AuthError(
            'Enter your name and department. Keep your bio within 1000 characters.',
          );
        await db
          .prepare('UPDATE users SET name=?,department=?,bio=? WHERE id=?')
          .run(name.trim(), department.trim(), bio.trim(), req.user.id);
        await audit(req.user, 'Updated profile');
        res.json({
          user: safe(await db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)),
        });
      });
      app.post('/api/notifications/read', async (req, res) => {
        await db
          .prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL')
          .run(new Date().toISOString(), req.user.id);
        res.json({ ok: true });
      });
    },
  };
}
