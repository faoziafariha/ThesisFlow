import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.js';
import { openPostgres } from '../server/postgres.js';
import { createApp } from '../server/app.js';
import { fakeIdentityProvider } from './fixtures/identity.js';
let db, server, base, studentId, supervisorId, projectId;
const provider = fakeIdentityProvider(),
  cookies = {};
const password = 'A-real-test-password-2026';
const owner = 'owner@university.test',
  student = 'student@university.test',
  supervisor = 'supervisor@university.test';
before(async () => {
  db = process.env.TEST_DATABASE_URL
    ? await openPostgres(process.env.TEST_DATABASE_URL, {
        schema: `test_accounts_${Date.now()}_${process.pid}`,
      })
    : openDatabase(':memory:');
  server = createApp(db, { authProvider: provider, ownerEmail: owner }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  server?.close();
  if (db?.dropTestSchema) await db.dropTestSchema();
  await db?.close();
});
async function request(path, { method = 'GET', body, as, raw = false } = {}) {
  const response = await fetch(base + path, {
    method,
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', ...(as ? { cookie: cookies[as] } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = {
    status: response.status,
    data: raw ? await response.arrayBuffer() : await response.json(),
  };
  if (response.headers.get('set-cookie') && as)
    cookies[as] = response.headers.get('set-cookie').split(';')[0];
  return result;
}
async function register(email, role = 'student', id = email) {
  return request('/auth/register', {
    method: 'POST',
    body: {
      name: email.split('@')[0],
      email,
      password,
      role,
      department: 'Computer Science',
      student_identifier: id,
    },
  });
}
async function verify(email) {
  return request('/auth/verify-email', {
    method: 'POST',
    body: { email, code: provider.code(email) },
  });
}
async function login(email, as) {
  return request('/auth/login', { method: 'POST', as, body: { email, password } });
}
test('registration validates roles, passwords and reserves demo identities', async () => {
  assert.equal((await register('forged@university.test', 'admin')).status, 400);
  assert.equal((await register('new@demo.thesisflow.app')).status, 400);
  assert.equal(
    (
      await request('/auth/register', {
        method: 'POST',
        body: {
          name: 'Weak',
          email: 'weak@university.test',
          password: 'short',
          role: 'student',
          department: 'CSE',
          student_identifier: '001',
        },
      })
    ).status,
    400,
  );
});
test('owner must verify email before becoming an administrator', async () => {
  assert.equal((await register(owner, 'supervisor')).status, 201);
  assert.equal((await login(owner, 'owner')).status, 403);
  assert.equal((await verify(owner)).data.approved, true);
  const result = await login(owner, 'owner');
  assert.equal(result.status, 200);
  assert.equal(result.data.user.role, 'admin');
  assert.equal(result.data.user.isDemo, false);
});
test('students register, verify email and see an honest pending approval page', async () => {
  assert.equal((await register(student, 'student', 'CS2026001')).status, 201);
  assert.equal((await login(student, 'student')).data.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(
    (
      await request('/auth/verify-email', {
        method: 'POST',
        body: { email: student, code: '000000' },
      })
    ).status,
    400,
  );
  assert.equal((await verify(student)).data.approved, false);
  const result = await login(student, 'student');
  studentId = result.data.user.id;
  assert.equal(result.status, 200);
  assert.equal(result.data.user.approved, false);
  assert.deepEqual((await request('/workspace', { as: 'student' })).data.projects, []);
  assert.equal(
    (await request('/projects', { as: 'student', method: 'POST', body: {} })).status,
    403,
  );
});
test('duplicate emails and student IDs cannot create competing accounts', async () => {
  assert.equal((await register(student, 'student', 'OTHER')).status, 409);
  assert.equal((await register('another@university.test', 'student', 'CS2026001')).status, 409);
});
test('public demo administrator cannot read or approve registered users', async () => {
  assert.equal(
    (await request('/auth/demo', { method: 'POST', as: 'demoAdmin', body: { role: 'admin' } }))
      .status,
    200,
  );
  const workspace = (await request('/workspace', { as: 'demoAdmin' })).data;
  assert.ok(workspace.users.every((user) => user.email.endsWith('@demo.thesisflow.app')));
  assert.equal(
    (await request(`/users/${studentId}/approve`, { as: 'demoAdmin', method: 'PATCH' })).status,
    404,
  );
  assert.equal(
    (
      await request(`/users/${studentId}/status`, {
        as: 'demoAdmin',
        method: 'PATCH',
        body: { status: 'suspended', note: 'Not permitted' },
      })
    ).status,
    404,
  );
  const real = (await request('/workspace', { as: 'owner' })).data;
  assert.ok(real.users.every((user) => !user.email.endsWith('@demo.thesisflow.app')));
  assert.equal(real.projects.length, 0);
  assert.equal(real.deadlines.length, 0);
});
test('only verified accounts can be approved; supervisors require approval too', async () => {
  assert.equal((await register(supervisor, 'supervisor')).status, 201);
  supervisorId = (await db.prepare('SELECT id FROM users WHERE email=?').get(supervisor)).id;
  assert.equal(
    (await request(`/users/${supervisorId}/approve`, { as: 'owner', method: 'PATCH' })).status,
    409,
  );
  await verify(supervisor);
  assert.equal(
    (await request(`/users/${supervisorId}/approve`, { as: 'owner', method: 'PATCH' })).status,
    200,
  );
  assert.equal(
    (await request(`/users/${studentId}/approve`, { as: 'owner', method: 'PATCH' })).status,
    200,
  );
  await login(student, 'student');
  await login(supervisor, 'supervisor');
  const workspace = (await request('/workspace', { as: 'student' })).data;
  assert.equal(workspace.supervisors.length, 1);
  assert.equal(workspace.supervisors[0].id, supervisorId);
});
test('real proposals enforce supervisor separation and support editing and resubmission', async () => {
  const payload = {
    title: 'Campus accessibility research',
    abstract: 'A real academic proposal evaluating the accessibility of campus navigation tools.',
    area: 'Accessibility',
    supervisor_id: 2,
  };
  assert.equal(
    (await request('/projects', { as: 'student', method: 'POST', body: payload })).status,
    400,
  );
  const created = await request('/projects', {
    as: 'student',
    method: 'POST',
    body: { ...payload, supervisor_id: supervisorId },
  });
  assert.equal(created.status, 201);
  projectId = created.data.id;
  assert.equal(
    (
      await request(`/projects/${projectId}`, {
        as: 'student',
        method: 'PATCH',
        body: {
          ...payload,
          supervisor_id: supervisorId,
          title: 'Revised campus accessibility research',
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(`/projects/${projectId}/reviews`, {
        as: 'supervisor',
        method: 'POST',
        body: {
          comment: 'Please include participant evaluation criteria.',
          decision: 'Changes requested',
        },
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await request(`/projects/${projectId}`, {
        as: 'student',
        method: 'PATCH',
        body: { ...payload, supervisor_id: supervisorId },
      })
    ).status,
    200,
  );
  await request(`/projects/${projectId}/reviews`, {
    as: 'supervisor',
    method: 'POST',
    body: { comment: 'Revision accepted. Proceed with implementation.', decision: 'Approved' },
  });
  assert.equal(
    (
      await request(`/projects/${projectId}`, {
        as: 'student',
        method: 'PATCH',
        body: { ...payload, supervisor_id: supervisorId },
      })
    ).status,
    409,
  );
  assert.equal(
    (await request('/workspace', { as: 'demoAdmin' })).data.projects.some(
      (project) => project.id === projectId,
    ),
    false,
  );
});
test('messages are shared only with project participants and its own administrators', async () => {
  assert.equal(
    (
      await request(`/projects/${projectId}/messages`, {
        as: 'student',
        method: 'POST',
        body: { message: 'Can we discuss the evaluation plan?' },
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await request(`/projects/${projectId}/messages`, {
        as: 'supervisor',
        method: 'POST',
        body: { message: 'Yes, bring a draft rubric to the meeting.' },
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await request(`/projects/${projectId}/messages`, {
        as: 'demoAdmin',
        method: 'POST',
        body: { message: 'Unauthorized message' },
      })
    ).status,
    404,
  );
  const workspace = (await request('/workspace', { as: 'student' })).data;
  assert.equal(workspace.messages.length, 2);
  assert.equal((await request('/workspace', { as: 'demoAdmin' })).data.messages.length, 0);
  assert.ok(workspace.notifications.some((item) => item.read_at === null));
  await request('/notifications/read', { as: 'student', method: 'POST' });
  assert.ok(
    (await request('/workspace', { as: 'student' })).data.notifications.every(
      (item) => item.read_at !== null,
    ),
  );
});
test('profile edits persist without allowing role or approval escalation', async () => {
  assert.equal(
    (
      await request('/profile', {
        as: 'student',
        method: 'PATCH',
        body: {
          name: 'Student Researcher',
          department: 'CSE',
          bio: 'Accessible software systems',
          role: 'admin',
          approved: 1,
        },
      })
    ).status,
    200,
  );
  const result = (await request('/auth/me', { as: 'student' })).data.user;
  assert.equal(result.name, 'Student Researcher');
  assert.equal(result.role, 'student');
});
test('real deadlines support edit/delete while demo admins cannot access them', async () => {
  await request('/deadlines', {
    as: 'owner',
    method: 'POST',
    body: {
      title: 'Proposal review',
      description: 'Submit the final proposal.',
      due_date: '2027-03-01',
    },
  });
  const deadline = (await request('/workspace', { as: 'owner' })).data.deadlines[0];
  assert.ok(deadline);
  assert.equal(
    (await request(`/deadlines/${deadline.id}`, { as: 'demoAdmin', method: 'PATCH', body: {} }))
      .status,
    404,
  );
  assert.equal(
    (
      await request(`/deadlines/${deadline.id}`, {
        as: 'owner',
        method: 'PATCH',
        body: {
          title: 'Revised proposal review',
          description: 'Submit the revised proposal.',
          due_date: '2027-03-08',
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (await request(`/deadlines/${deadline.id}`, { as: 'owner', method: 'DELETE' })).status,
    200,
  );
});
test('password reset rejects wrong codes and revokes existing application sessions', async () => {
  const beforeCookie = cookies.student;
  await request('/auth/forgot-password', { method: 'POST', body: { email: student } });
  assert.equal(
    (
      await request('/auth/reset-password', {
        method: 'POST',
        body: { email: student, code: '000000', password: 'New-password-for-student' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('/auth/reset-password', {
        method: 'POST',
        body: {
          email: student,
          code: provider.code(student, 'reset'),
          password: 'New-password-for-student',
        },
      })
    ).status,
    200,
  );
  cookies.student = beforeCookie;
  assert.equal((await request('/workspace', { as: 'student' })).status, 401);
  assert.equal((await login(student, 'student')).status, 401);
  assert.equal(
    (
      await request('/auth/login', {
        as: 'student',
        method: 'POST',
        body: { email: student, password: 'New-password-for-student' },
      })
    ).status,
    200,
  );
});
test('suspension revokes sessions and reapproval restores access', async () => {
  assert.equal(
    (
      await request(`/users/${studentId}/status`, {
        as: 'owner',
        method: 'PATCH',
        body: {
          status: 'suspended',
          note: 'Please contact the coordinator to confirm enrollment.',
        },
      })
    ).status,
    200,
  );
  assert.equal((await request('/workspace', { as: 'student' })).status, 401);
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: { email: student, password: 'New-password-for-student' },
      })
    ).data.code,
    'ACCOUNT_INACTIVE',
  );
  assert.equal(
    (await request(`/users/${studentId}/approve`, { as: 'owner', method: 'PATCH' })).status,
    200,
  );
  assert.equal(
    (
      await request('/auth/login', {
        as: 'student',
        method: 'POST',
        body: { email: student, password: 'New-password-for-student' },
      })
    ).status,
    200,
  );
});
test('forgot-password response does not disclose whether an account exists', async () => {
  assert.equal(
    (
      await request('/auth/forgot-password', {
        method: 'POST',
        body: { email: 'absent@university.test' },
      })
    ).data.message,
    (await request('/auth/forgot-password', { method: 'POST', body: { email: owner } })).data
      .message,
  );
});
