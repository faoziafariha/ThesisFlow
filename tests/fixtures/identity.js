// Deterministic identity provider for isolated tests only. Never imported by the runtime.
import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from '../../server/db.js';
import { AuthError } from '../../server/managed-auth.js';
export function fakeIdentityProvider() {
  const identities = new Map(),
    codes = new Map();
  let next = 120000;
  const send = (email, type) => codes.set(`${email}:${type}`, String(++next));
  return {
    identities,
    code(email, type = 'verify') {
      return codes.get(`${email}:${type}`);
    },
    async register({ name, email, password }) {
      if (identities.has(email)) throw new AuthError('Account exists', 409, 'ACCOUNT_EXISTS');
      const user = {
        id: randomUUID(),
        name,
        email,
        emailVerified: false,
        password: hashPassword(password),
      };
      identities.set(email, user);
      send(email, 'verify');
      return { user };
    },
    async login({ email, password }) {
      const user = identities.get(email);
      if (!user || !verifyPassword(password, user.password))
        throw new AuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
      if (!user.emailVerified) throw new AuthError('Verify your email.', 403, 'EMAIL_NOT_VERIFIED');
      return user;
    },
    async verify({ email, code }) {
      const user = identities.get(email);
      if (!user || code !== codes.get(`${email}:verify`)) throw new AuthError('Invalid code');
      codes.delete(`${email}:verify`);
      user.emailVerified = true;
      return { user };
    },
    async resend({ email }) {
      if (identities.has(email)) send(email, 'verify');
      return {};
    },
    async forgot({ email }) {
      if (identities.has(email)) send(email, 'reset');
      return {};
    },
    async reset({ email, code, password }) {
      const user = identities.get(email);
      if (!user || code !== codes.get(`${email}:reset`)) throw new AuthError('Invalid code');
      codes.delete(`${email}:reset`);
      user.password = hashPassword(password);
      return {};
    },
  };
}
