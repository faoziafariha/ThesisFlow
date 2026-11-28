import { useState } from 'react';
import { api } from '../lib/api';
type AdminUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  approved: boolean;
  email_verified?: number;
  account_status?: string;
  department?: string;
  student_identifier?: string;
  approval_note?: string;
};
type Act = (action: () => Promise<unknown>, success: string) => Promise<boolean>;
export function AccountManagement({
  users,
  act,
  demo,
}: {
  users: AdminUser[];
  act: Act;
  demo: boolean;
}) {
  const [target, setTarget] = useState<AdminUser | null>(null),
    [status, setStatus] = useState('rejected');
  return (
    <section className="panel">
      <h2>Account approvals</h2>
      <p className="muted">
        {demo
          ? 'This demo administrator can manage sample accounts only. Registered users are hidden.'
          : 'Review verified students and supervisors. Suspending or rejecting an account revokes its sessions.'}
      </p>
      {target && (
        <form
          className="account-review"
          onSubmit={async (e) => {
            e.preventDefault();
            const note = new FormData(e.currentTarget).get('note');
            if (
              await act(
                () => api(`/users/${target.id}/status`, 'PATCH', { status, note }),
                `Account ${status}`,
              )
            )
              setTarget(null);
          }}
        >
          <h3>
            {status === 'suspended' ? 'Suspend' : 'Reject'} {target.name}
          </h3>
          <label>
            Reason
            <textarea
              name="note"
              minLength={5}
              maxLength={500}
              required
              placeholder="Explain the decision so the user knows what to do next."
            />
          </label>
          <div className="button-row">
            <button className="primary">Confirm decision</button>
            <button className="secondary" type="button" onClick={() => setTarget(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email / department</th>
              <th>Role</th>
              <th>Verification</th>
              <th>Access</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  {user.name}
                  {user.student_identifier && (
                    <small className="block">{user.student_identifier}</small>
                  )}
                </td>
                <td>
                  {user.email}
                  <small className="block">{user.department}</small>
                </td>
                <td>{user.role}</td>
                <td>{user.email_verified ? 'Verified' : 'Not verified'}</td>
                <td>
                  <span className={user.approved ? 'badge approved' : 'badge proposed'}>
                    {user.approved
                      ? 'Approved'
                      : user.account_status === 'rejected'
                        ? 'Rejected'
                        : user.account_status === 'suspended'
                          ? 'Suspended'
                          : 'Pending'}
                  </span>
                  {user.approval_note && <small className="block">{user.approval_note}</small>}
                </td>
                <td>
                  <div className="button-row">
                    {!user.approved && (
                      <button
                        className="secondary"
                        disabled={!user.email_verified}
                        title={
                          !user.email_verified
                            ? 'The user must verify their email first'
                            : undefined
                        }
                        onClick={() =>
                          void act(
                            () => api(`/users/${user.id}/approve`, 'PATCH'),
                            'Account approved',
                          )
                        }
                      >
                        Approve account
                      </button>
                    )}
                    {user.role !== 'admin' && (
                      <button
                        className="text-button"
                        onClick={() => {
                          setTarget(user);
                          setStatus(user.approved ? 'suspended' : 'rejected');
                        }}
                      >
                        {user.approved ? 'Suspend' : 'Reject'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!users.length && <p className="muted">New registrations will appear here.</p>}
    </section>
  );
}
