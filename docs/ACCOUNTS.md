# Registered accounts and academic workflows

## Creating an account

Choose **Create an account** on the sign-in page. Students provide a student ID; supervisors provide their name, department, email and a password of 12–128 characters. Public registration never accepts an administrator role.

A six-digit email code verifies ownership. Until an administrator approves the verified account, signing in shows a pending-review screen and no academic records. Incorrect/expired codes can be replaced with **Resend verification code**. **Forgot password?** sends a separate one-time code and supports setting a new password; a successful reset revokes the portal's existing sessions.

Neon Auth manages email/password identities and email codes. The application stores the identity subject and academic profile, not a reusable local password for registered users. Shared demo accounts retain their local demo password. Sending a new verification code is not an approval bypass.

## First administrator

Set `OWNER_EMAIL` as a server-side environment variable. The person controlling that address registers through the same public form, verifies their email, and signs in. Only that verified address is automatically promoted to administrator. There is no public admin password, "first signup wins" rule, or client-controlled admin flag. Do not commit owner credentials.

The owner then opens **Administration** to approve verified supervisor and student accounts. Unverified accounts cannot be approved. Administrators can reject or suspend a non-admin account with a reason; this immediately revokes its active sessions. They can approve it again after review.

## Demo isolation

The public Student/Supervisor/Admin buttons use an isolated set of sample users. They cannot read real profiles, approve/suspend registered users, select real supervisors, access real projects/files/messages, or edit real deadlines. Real users cannot choose a demo supervisor. Real administrators review real records only. Existing demo data is preserved by migration 002.

## Academic work

- Approved students choose an approved supervisor and submit a proposal.
- Pending proposals and proposals requesting changes can be edited and resubmitted.
- Assigned supervisors approve, request changes, provide feedback, update the research state and mark work complete.
- Students update progress for approved/in-progress work and submit versioned PDFs up to 2 MB.
- Project conversations are persisted and visible only to the student, assigned supervisor and administrators in the same real/demo workspace. Use **Refresh workspace** to fetch messages and reviews from other users.
- Administrators create, edit and delete deadlines. Notifications can be marked read. Profiles can be edited without changing account role/approval.

## Deployment configuration

- `DATABASE_URL`: existing persistent PostgreSQL connection on Vercel.
- `NEON_AUTH_URL`: managed Better Auth API endpoint. Without it, the server clearly reports registration as unconfigured; it never fakes email delivery.
- `OWNER_EMAIL`: private owner bootstrap address.
- `APP_URL`: stable HTTPS application origin, also configured as a trusted origin in Neon Auth.

Enable email/password, require email verification, select OTP verification, enable verification on signup, and revoke provider sessions on reset in Neon Auth. Keep the production origin explicit. The current low-volume deployment uses Neon's shared email sender; it is quota-limited, and Neon recommends dedicated SMTP for production-volume mail. No paid email service or paid hosting plan was provisioned.

For local development, copy `.env.example` to `.env` and set the auth endpoint/owner if you need real registration. Node and Compose read that file. The default demo runs without external auth. Tests use a test-only in-memory provider/mailbox; no production runtime imports it and the fixture server binds only to loopback.

## Migration and tests

Migration `002-real-accounts.sql` is recorded in `schema_migrations` and applied once under the existing PostgreSQL advisory lock. SQLite has the same additive migration. It preserves existing records while marking legacy sample accounts/deadlines as demo data. Later cold starts do not rewrite new real data.

Tests cover signup validation, verification/approval boundaries, verified owner bootstrap, duplicate email/student IDs, demo-vs-real isolation, proposal revision, conversations, profile privilege escalation attempts, deadline edits, password reset and session revocation, suspension/reapproval, and account-enumeration-resistant recovery responses. The browser suite verifies the full registration-to-approval-to-password-reset flow with a test-only mailbox.
