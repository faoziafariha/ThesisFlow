export class AuthError extends Error {
  constructor(message, status = 400, code = 'AUTH_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function createNeonAuth({
  baseUrl = process.env.NEON_AUTH_URL,
  origin = process.env.APP_URL || 'https://thesisflow-wine.vercel.app',
} = {}) {
  if (!baseUrl) return null;
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:') throw new Error('Managed authentication requires HTTPS');
  async function call(path, body) {
    let response;
    try {
      response = await fetch(base.href.replace(/\/$/, '') + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new AuthError(
        'Authentication service is unavailable. Please try again.',
        503,
        'AUTH_UNAVAILABLE',
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = data.code || data.error?.code || 'AUTH_ERROR';
      if (response.status === 429)
        throw new AuthError('Too many attempts. Please wait before trying again.', 429, code);
      if (code.includes('EMAIL_NOT_VERIFIED'))
        throw new AuthError(
          'Verify your email address before signing in.',
          403,
          'EMAIL_NOT_VERIFIED',
        );
      if (response.status >= 500)
        throw new AuthError(
          'Authentication service is unavailable. Please try again.',
          503,
          'AUTH_UNAVAILABLE',
        );
      if (path === '/sign-in/email')
        throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
      if (code.includes('ALREADY') || response.status === 409)
        throw new AuthError(
          'An account already exists. Sign in or reset your password.',
          409,
          'ACCOUNT_EXISTS',
        );
      throw new AuthError(
        path.includes('reset-password') || path.includes('verify-email')
          ? 'The code is invalid or expired. Request a new code.'
          : 'Unable to complete the request. Check your details and try again.',
        400,
        code,
      );
    }
    return data;
  }
  return {
    async register({ name, email, password }) {
      return call('/sign-up/email', { name, email, password });
    },
    async login({ email, password }) {
      const result = await call('/sign-in/email', { email, password });
      if (!result.user?.emailVerified)
        throw new AuthError(
          'Verify your email address before signing in.',
          403,
          'EMAIL_NOT_VERIFIED',
        );
      return result.user;
    },
    async verify({ email, code }) {
      return call('/email-otp/verify-email', { email, otp: code });
    },
    async resend({ email }) {
      return call('/email-otp/send-verification-otp', { email, type: 'email-verification' });
    },
    async forgot({ email }) {
      return call('/email-otp/request-password-reset', { email });
    },
    async reset({ email, code, password }) {
      return call('/email-otp/reset-password', { email, otp: code, password });
    },
  };
}
