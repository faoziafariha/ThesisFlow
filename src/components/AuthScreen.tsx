import { useState, type FormEvent } from 'react';
import {
  GraduationCap,
  BookOpen,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowUpRight,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';
export function AuthScreen({
  demo,
  registration,
  onAuthenticated,
}: {
  demo: boolean;
  registration: boolean;
  onAuthenticated: () => Promise<void>;
}) {
  const authPaths: Record<Mode, string> = {
    login: '/',
    signup: '/signup',
    verify: '/verify-email',
    forgot: '/forgot-password',
    reset: '/reset-password',
  };
  const initialMode = Object.entries(authPaths).find(
    ([, path]) => path === window.location.pathname,
  )?.[0] as Mode | undefined;
  const [mode, setModeState] = useState<Mode>(initialMode || 'login'),
    [email, setEmail] = useState(''),
    [role, setRole] = useState('student'),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const setMode = (next: Mode) => {
    setModeState(next);
    window.history.replaceState(null, '', authPaths[next]);
  };
  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setMessage('');
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if ((mode === 'signup' || mode === 'reset') && form.password !== form.confirm_password)
        throw new Error('The passwords do not match.');
      if (mode === 'login') {
        await api('/auth/login', 'POST', { email, password: form.password });
        window.history.replaceState(null, '', '/');
        await onAuthenticated();
      }
      if (mode === 'signup') {
        const result = await api('/auth/register', 'POST', { ...form, email, role });
        setMode('verify');
        setMessage(result.message);
      }
      if (mode === 'verify') {
        const result = await api('/auth/verify-email', 'POST', { email, code: form.code });
        setMode('login');
        setMessage(result.message);
      }
      if (mode === 'forgot') {
        const result = await api('/auth/forgot-password', 'POST', { email });
        setMode('reset');
        setMessage(result.message);
      }
      if (mode === 'reset') {
        const result = await api('/auth/reset-password', 'POST', {
          email,
          code: form.code,
          password: form.password,
        });
        setMode('login');
        setMessage(result.message);
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') setMode('verify');
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError('');
    try {
      const result = await api('/auth/resend-verification', 'POST', { email });
      setMessage(result.message);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function demoLogin(role: string) {
    setBusy(true);
    setError('');
    try {
      await api('/auth/demo', 'POST', { role });
      window.history.replaceState(null, '', '/');
      await onAuthenticated();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const titles = {
    login: 'Your research starts here.',
    signup: 'Create your account.',
    verify: 'Verify your email.',
    forgot: 'Recover your account.',
    reset: 'Choose a new password.',
  };
  return (
    <div className="login-shell">
      <div className="login-story">
        <div className="brand">
          <GraduationCap />
          <span>
            thesis<span className="brand-light">flow</span>
            <small>ACADEMIC WORKSPACE</small>
          </span>
        </div>
        <div>
          <span className="eyebrow">FROM FIRST IDEA TO FINAL DEFENSE</span>
          <h1>
            Great research.
            <br />A clearer path.
          </h1>
          <p>
            One shared workspace for the people, ideas, and milestones behind your next discovery.
          </p>
          <div className="story-tags">
            <span>
              <CheckCircle2 size={16} />
              Proposals & reviews
            </span>
            <span>
              <CheckCircle2 size={16} />
              Progress & submissions
            </span>
          </div>
        </div>
        <p className="story-footer">Inspired by the CUET Thesis & Project Portal · CSE</p>
      </div>
      <main className="login-panel">
        <div className="login-card">
          <span className="eyebrow">WELCOME TO THESISFLOW</span>
          <h2>{titles[mode]}</h2>
          <p className="muted">
            {mode === 'login'
              ? 'Sign in or create an account to join your academic workspace.'
              : mode === 'signup'
                ? 'Students and supervisors can register. Email verification and administrator approval protect your workspace.'
                : mode === 'verify'
                  ? 'Enter the six-digit code sent to your email address.'
                  : mode === 'forgot'
                    ? 'We will email a code if an account exists.'
                    : 'Enter the code from your email and a password of at least 12 characters.'}
          </p>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="success-message" role="status">
              {message}
            </div>
          )}
          {mode === 'signup' && !registration && (
            <div className="error">
              Registration is not configured on this server. Contact the administrator or explore
              the isolated demo.
            </div>
          )}
          <form onSubmit={submit} key={mode}>
            {mode === 'signup' && (
              <>
                <label>
                  Full name
                  <input name="name" required minLength={2} maxLength={100} autoComplete="name" />
                </label>
                <div className="form-grid">
                  <label>
                    Account type
                    <select value={role} onChange={(e) => setRole(e.target.value)}>
                      <option value="student">Student</option>
                      <option value="supervisor">Supervisor</option>
                    </select>
                  </label>
                  <label>
                    Department
                    <input
                      name="department"
                      required
                      minLength={2}
                      maxLength={100}
                      placeholder="e.g. Computer Science"
                    />
                  </label>
                </div>
                {role === 'student' && (
                  <label>
                    Student ID
                    <input
                      name="student_identifier"
                      required
                      minLength={2}
                      maxLength={40}
                      autoComplete="off"
                    />
                  </label>
                )}
              </>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
              />
            </label>
            {(mode === 'verify' || mode === 'reset') && (
              <label>
                Verification code
                <input
                  name="code"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  autoComplete="one-time-code"
                  placeholder="Six-digit email code"
                />
              </label>
            )}
            {['login', 'signup', 'reset'].includes(mode) && (
              <label>
                {mode === 'reset' ? 'New password' : 'Password'}
                <input
                  name="password"
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 12}
                  maxLength={128}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </label>
            )}
            {(mode === 'signup' || mode === 'reset') && (
              <>
                <label>
                  Confirm password
                  <input
                    name="confirm_password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
                <p className="fine">
                  Use at least 12 characters. Your email and password are managed securely by Neon
                  Auth.
                </p>
              </>
            )}
            <button
              className="primary full"
              disabled={busy || (mode === 'signup' && !registration)}
            >
              {busy
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : mode === 'verify'
                      ? 'Verify email'
                      : mode === 'forgot'
                        ? 'Send reset code'
                        : 'Reset password'}
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="auth-links">
            {mode === 'login' ? (
              <>
                <button onClick={() => switchMode('signup')}>Create an account</button>
                <button onClick={() => switchMode('forgot')}>Forgot password?</button>
              </>
            ) : (
              <button onClick={() => switchMode('login')}>Back to sign in</button>
            )}
            {mode === 'verify' && (
              <button disabled={busy || !email} onClick={() => void resend()}>
                Resend verification code
              </button>
            )}
            {mode === 'reset' && (
              <button onClick={() => switchMode('forgot')}>Request a new reset code</button>
            )}
          </div>
          {demo && mode === 'login' && (
            <>
              <div className="divider">EXPLORE THE ISOLATED DEMO</div>
              <div className="demo-roles">
                {['student', 'supervisor', 'admin'].map((role, index) => (
                  <button key={role} disabled={busy} onClick={() => void demoLogin(role)}>
                    {index === 0 ? <GraduationCap /> : index === 1 ? <BookOpen /> : <ShieldCheck />}
                    <span>{role[0].toUpperCase() + role.slice(1)}</span>
                    <ArrowUpRight size={16} />
                  </button>
                ))}
              </div>
              <p className="fine">
                Demo users can access sample records only. Registered accounts have a separate
                workspace.
              </p>
            </>
          )}
          <div className="login-meta">
            <span>Verified accounts</span>
            <span>Private academic records</span>
          </div>
        </div>
      </main>
    </div>
  );
}
