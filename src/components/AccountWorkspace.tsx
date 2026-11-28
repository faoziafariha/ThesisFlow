import { useState } from 'react';
import { api } from '../lib/api';
export type AccountUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  approved: boolean;
  isDemo: boolean;
  emailVerified: boolean;
  accountStatus: string;
  department: string;
  studentIdentifier: string;
  bio: string;
  approvalNote: string;
};
type Act = (action: () => Promise<unknown>, success: string) => Promise<boolean>;
export function PendingAccount({
  user,
  onLogout,
}: {
  user: AccountUser;
  onLogout: () => Promise<void>;
}) {
  return (
    <main className="account-pending">
      <span className="eyebrow">THESISFLOW ACCOUNT</span>
      <h1>Your account is awaiting review.</h1>
      <p>
        Your email address is verified. An administrator needs to approve your {user.role} account
        before you can access academic records.
      </p>
      <section className="panel">
        <strong>{user.name}</strong>
        <p>
          {user.email}
          <br />
          {user.department}
          {user.studentIdentifier && <> · {user.studentIdentifier}</>}
        </p>
        <span className="badge proposed">Pending approval</span>
        {user.approvalNote && <p>{user.approvalNote}</p>}
      </section>
      <div className="button-row">
        <button className="primary" onClick={() => location.reload()}>
          Check approval status
        </button>
        <button className="secondary" onClick={() => void onLogout()}>
          Sign out
        </button>
      </div>
    </main>
  );
}
export function Profile({
  user,
  act,
  onPasswordReset,
}: {
  user: AccountUser;
  act: Act;
  onPasswordReset: () => void;
}) {
  const [reset, setReset] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  return (
    <div className="detail-layout">
      <section className="panel">
        <h2>My profile</h2>
        <p className="muted">Keep your name, department and research interests up to date.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            await act(() => api('/profile', 'PATCH', fields), 'Profile updated');
          }}
        >
          <label>
            Full name
            <input name="name" defaultValue={user.name} required minLength={2} maxLength={100} />
          </label>
          <label>
            Email address
            <input value={user.email} readOnly />
            <small>Email is tied to your verified identity.</small>
          </label>
          <label>
            Department
            <input
              name="department"
              defaultValue={user.department}
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          {user.studentIdentifier && (
            <label>
              Student ID
              <input value={user.studentIdentifier} readOnly />
            </label>
          )}
          <label>
            Research interests / bio
            <textarea name="bio" defaultValue={user.bio} maxLength={1000} />
          </label>
          <button className="primary">Save profile</button>
        </form>
      </section>
      <section className="panel">
        <h2>Account security</h2>
        <p>
          <span className="badge approved">
            {user.isDemo ? 'Isolated demo account' : 'Verified email'}
          </span>
        </p>
        <p className="muted">
          {user.isDemo
            ? 'Demo credentials are shared. Create a verified account to manage your own academic work.'
            : 'A password reset code will be sent to your verified email. Resetting your password signs out all existing sessions.'}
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
        {!user.isDemo && !reset && (
          <button
            className="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                const result = await api('/auth/forgot-password', 'POST', { email: user.email });
                setMessage(result.message);
                setReset(true);
              } catch (error) {
                setError((error as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Send password reset code
          </button>
        )}
        {reset && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = Object.fromEntries(new FormData(e.currentTarget));
              if (fields.password !== fields.confirm_password) {
                setError('The passwords do not match.');
                return;
              }
              setBusy(true);
              setError('');
              try {
                await api('/auth/reset-password', 'POST', {
                  email: user.email,
                  code: fields.code,
                  password: fields.password,
                });
                onPasswordReset();
              } catch (error) {
                setError((error as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Email code
              <input
                name="code"
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
            </label>
            <label>
              New password
              <input
                name="password"
                type="password"
                minLength={12}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirm_password"
                type="password"
                minLength={12}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
            <button className="primary" disabled={busy}>
              Reset password and sign out
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
export function ProjectMessages({
  projectId,
  messages,
  act,
}: {
  projectId: number;
  messages: {
    id: number;
    project_id: number;
    author: string;
    message: string;
    created_at: string;
  }[];
  act: Act;
}) {
  return (
    <section className="panel">
      <h2>Project conversation</h2>
      <p className="muted">
        Messages are shared with the student, assigned supervisor and administrators.
      </p>
      <div className="message-list">
        {messages
          .filter((m) => m.project_id === projectId)
          .map((m) => (
            <article className="project-message" key={m.id}>
              <strong>{m.author}</strong>
              <small>{new Date(m.created_at.replace(' ', 'T')).toLocaleString()}</small>
              <p>{m.message}</p>
            </article>
          ))}
        {!messages.some((m) => m.project_id === projectId) && (
          <p className="muted">No messages yet. Start a conversation about this project.</p>
        )}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const message = new FormData(form).get('message');
          if (
            await act(
              () => api(`/projects/${projectId}/messages`, 'POST', { message }),
              'Message sent',
            )
          )
            form.reset();
        }}
      >
        <label>
          Message
          <textarea
            name="message"
            minLength={1}
            maxLength={3000}
            required
            placeholder="Ask a question or share an update…"
          />
        </label>
        <button className="primary">Send message</button>
      </form>
    </section>
  );
}
