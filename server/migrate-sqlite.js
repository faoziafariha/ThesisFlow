// SQLite development and test migration. Production applies the versioned SQL equivalent.
export function migrateSqlite(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY)');
  if (db.prepare('SELECT name FROM schema_migrations WHERE name=?').get('002-real-accounts'))
    return;
  db.exec('BEGIN');
  try {
    const columns = {
      is_demo: 'INTEGER NOT NULL DEFAULT 0',
      email_verified: 'INTEGER NOT NULL DEFAULT 0',
      auth_subject: 'TEXT',
      department: "TEXT NOT NULL DEFAULT ''",
      student_identifier: "TEXT NOT NULL DEFAULT ''",
      bio: "TEXT NOT NULL DEFAULT ''",
      account_status: "TEXT NOT NULL DEFAULT 'pending'",
      approval_note: "TEXT NOT NULL DEFAULT ''",
    };
    for (const [name, type] of Object.entries(columns))
      db.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
    db.exec(`ALTER TABLE deadlines ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE notifications ADD COLUMN read_at TEXT;
      UPDATE users SET is_demo=1,email_verified=1,account_status=CASE WHEN approved=1 THEN 'active' ELSE 'pending' END WHERE email LIKE '%@demo.thesisflow.app';
      UPDATE deadlines SET is_demo=1;
      CREATE UNIQUE INDEX users_auth_subject ON users(auth_subject) WHERE auth_subject IS NOT NULL;
      CREATE UNIQUE INDEX users_student_identifier ON users(student_identifier) WHERE is_demo=0 AND role='student' AND student_identifier<>'';
      CREATE TABLE project_messages(id INTEGER PRIMARY KEY,project_id INTEGER NOT NULL REFERENCES projects(id),author_id INTEGER NOT NULL REFERENCES users(id),message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE auth_attempts(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,window_start INTEGER NOT NULL);
      CREATE INDEX sessions_by_user ON sessions(user_id);
      CREATE INDEX projects_by_student ON projects(student_id);
      CREATE INDEX projects_by_supervisor ON projects(supervisor_id);
      CREATE INDEX messages_by_project ON project_messages(project_id);`);
    db.prepare('INSERT INTO schema_migrations(name) VALUES(?)').run('002-real-accounts');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
