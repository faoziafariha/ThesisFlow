const text = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
export function mountWorkflowRoutes(app, db, { role, visible, project, audit }) {
  app.patch('/api/projects/:id', role('student'), async (req, res) => {
    const p = await project(req.params.id);
    if (!visible(req.user, p)) return res.status(404).json({ error: 'Project not found' });
    if (!['Proposed', 'Changes requested'].includes(p.status))
      return res
        .status(409)
        .json({ error: 'Only pending proposals or proposals requesting changes can be edited.' });
    const { title, abstract, area, supervisor_id } = req.body;
    if (
      !text(title, 8, 160) ||
      !text(abstract, 30, 5000) ||
      !text(area, 2, 80) ||
      !Number.isInteger(supervisor_id) ||
      !(await db
        .prepare(
          "SELECT id FROM users WHERE id=? AND role='supervisor' AND approved=1 AND is_demo=?",
        )
        .get(supervisor_id, req.user.is_demo))
    )
      return res
        .status(400)
        .json({ error: 'Provide a title, abstract, research area and approved supervisor.' });
    await db.batch([
      {
        sql: "UPDATE projects SET title=?,abstract=?,area=?,supervisor_id=?,status='Proposed' WHERE id=?",
        args: [title.trim(), abstract.trim(), area.trim(), supervisor_id, p.id],
      },
      {
        sql: 'INSERT INTO notifications(user_id,message) VALUES(?,?)',
        args: [supervisor_id, `Proposal updated: ${title.trim()}`],
      },
      {
        sql: 'INSERT INTO audit(user_id,action) VALUES(?,?)',
        args: [req.user.id, `Revised proposal ${p.id}`],
      },
    ]);
    res.json({ ok: true });
  });
  app.post('/api/projects/:id/messages', async (req, res) => {
    const p = await project(req.params.id);
    if (!visible(req.user, p)) return res.status(404).json({ error: 'Project not found' });
    if (!text(req.body.message, 1, 3000))
      return res.status(400).json({ error: 'Write a message of 1–3000 characters.' });
    const recipient = req.user.id === p.student_id ? p.supervisor_id : p.student_id;
    await db.batch([
      {
        sql: 'INSERT INTO project_messages(project_id,author_id,message) VALUES(?,?,?)',
        args: [p.id, req.user.id, req.body.message.trim()],
      },
      {
        sql: 'INSERT INTO notifications(user_id,message) VALUES(?,?)',
        args: [recipient, `New message on ${p.title}`],
      },
    ]);
    res.status(201).json({ ok: true });
  });
  app.patch('/api/users/:id/status', role('admin'), async (req, res) => {
    const u = await db
      .prepare('SELECT * FROM users WHERE id=? AND is_demo=?')
      .get(req.params.id, req.user.is_demo);
    if (!u) return res.status(404).json({ error: 'User not found' });
    if (u.id === req.user.id || u.role === 'admin')
      return res
        .status(409)
        .json({ error: 'Administrator accounts cannot be suspended or rejected here.' });
    const { status, note } = req.body;
    if (!['rejected', 'suspended'].includes(status) || !text(note, 5, 500))
      return res.status(400).json({ error: 'Provide a status and a reason of 5–500 characters.' });
    await db.batch([
      {
        sql: 'UPDATE users SET approved=0,account_status=?,approval_note=? WHERE id=?',
        args: [status, note.trim(), u.id],
      },
      { sql: 'DELETE FROM sessions WHERE user_id=?', args: [u.id] },
      {
        sql: 'INSERT INTO audit(user_id,action) VALUES(?,?)',
        args: [req.user.id, `${status} account ${u.id}: ${note.trim()}`],
      },
    ]);
    res.json({ ok: true });
  });
  app.patch('/api/deadlines/:id', role('admin'), async (req, res) => {
    const d = await db
      .prepare('SELECT id FROM deadlines WHERE id=? AND is_demo=?')
      .get(req.params.id, req.user.is_demo);
    if (!d) return res.status(404).json({ error: 'Deadline not found' });
    const { title, description, due_date } = req.body;
    if (
      !text(title, 3, 120) ||
      !text(description, 3, 1000) ||
      typeof due_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(due_date) ||
      !Number.isFinite(Date.parse(due_date)) ||
      new Date(due_date).toISOString().slice(0, 10) !== due_date
    )
      return res.status(400).json({ error: 'Enter a title, description and valid date.' });
    await db
      .prepare('UPDATE deadlines SET title=?,description=?,due_date=? WHERE id=?')
      .run(title.trim(), description.trim(), due_date, d.id);
    await audit(req.user, `Updated deadline ${d.id}`);
    res.json({ ok: true });
  });
  app.delete('/api/deadlines/:id', role('admin'), async (req, res) => {
    const d = await db
      .prepare('SELECT id FROM deadlines WHERE id=? AND is_demo=?')
      .get(req.params.id, req.user.is_demo);
    if (!d) return res.status(404).json({ error: 'Deadline not found' });
    await db.prepare('DELETE FROM deadlines WHERE id=?').run(d.id);
    await audit(req.user, `Deleted deadline ${d.id}`);
    res.json({ ok: true });
  });
}
