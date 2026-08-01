/* ------------------------------------------------------------------
   Tilak Dhari Memorial College — Website Backend
   Node.js + Express + SQLite (node:sqlite) + file storage (multer)
   ------------------------------------------------------------------ */
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'tdmc-change-this-key';
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DB_FILE = path.join(__dirname, 'tdmc.db');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------------- database ---------------- */
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class TEXT NOT NULL,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    due_date TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS students (
    reg_no TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    class TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    reg_no TEXT NOT NULL DEFAULT '',
    student_name TEXT NOT NULL,
    class TEXT NOT NULL,
    submitted_at TEXT DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    FOREIGN KEY (reg_no) REFERENCES students(reg_no)
  );
  CREATE TABLE IF NOT EXISTS submission_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime TEXT,
    size INTEGER,
    FOREIGN KEY (submission_id) REFERENCES submissions(id)
  );
  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    message TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    month TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT DEFAULT '',
    tag TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);


/* migrate older databases that lack the reg_no column */
try { db.exec("ALTER TABLE submissions ADD COLUMN reg_no TEXT NOT NULL DEFAULT ''"); } catch (e) {}

/* teachers' portal: accounts + sessions */
db.exec(`
  CREATE TABLE IF NOT EXISTS teachers (
    teacher_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT DEFAULT '',
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS teacher_sessions (
    token TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);
try { db.exec("ALTER TABLE assignments ADD COLUMN posted_by TEXT NOT NULL DEFAULT ''"); } catch (e) {}

/* individual student records: attendance, fees, marks, remarks */
db.exec(`
  CREATE TABLE IF NOT EXISTS attendance (
    reg_no TEXT NOT NULL,
    month TEXT NOT NULL,
    working_days INTEGER NOT NULL,
    present_days INTEGER NOT NULL,
    PRIMARY KEY (reg_no, month)
  );
  CREATE TABLE IF NOT EXISTS fees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reg_no TEXT NOT NULL,
    item TEXT NOT NULL,
    amount REAL NOT NULL,
    due_date TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    paid_on TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS marks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reg_no TEXT NOT NULL,
    exam TEXT NOT NULL,
    subject TEXT NOT NULL,
    marks REAL NOT NULL,
    max_marks REAL NOT NULL
  );
  CREATE TABLE IF NOT EXISTS remarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reg_no TEXT NOT NULL,
    note TEXT NOT NULL,
    by_whom TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);
try { db.exec("ALTER TABLE students ADD COLUMN pin TEXT"); } catch (e) {}

/* seed one sample student record set so the dashboard can be demonstrated */
if (!db.prepare("SELECT 1 FROM students WHERE reg_no='TDMC/2026/0154'").get()) {
  db.prepare("INSERT INTO students (reg_no, name, class, pin) VALUES ('TDMC/2026/0154','Aarav Singh','X-A','1234')").run();
  const att = db.prepare('INSERT INTO attendance (reg_no, month, working_days, present_days) VALUES (?,?,?,?)');
  att.run('TDMC/2026/0154','2026-04',22,21); att.run('TDMC/2026/0154','2026-05',14,13); att.run('TDMC/2026/0154','2026-07',24,22);
  const fee = db.prepare('INSERT INTO fees (reg_no, item, amount, due_date, status, paid_on) VALUES (?,?,?,?,?,?)');
  fee.run('TDMC/2026/0154','Q1 Tuition (Apr-Jun)',7500,'2026-04-10','Paid','2026-04-08');
  fee.run('TDMC/2026/0154','Q2 Tuition (Jul-Sep)',7500,'2026-08-10','Pending','');
  fee.run('TDMC/2026/0154','Transport (Jul)',900,'2026-08-10','Pending','');
  const mk = db.prepare('INSERT INTO marks (reg_no, exam, subject, marks, max_marks) VALUES (?,?,?,?,?)');
  mk.run('TDMC/2026/0154','PT-1','Mathematics',38,40); mk.run('TDMC/2026/0154','PT-1','Science',35,40); mk.run('TDMC/2026/0154','PT-1','English',33,40);
  db.prepare("INSERT INTO remarks (reg_no, note, by_whom) VALUES ('TDMC/2026/0154','Good improvement in Mathematics. Please submit the Biology lab record on time.','Class Teacher')").run();
  console.log('Seeded sample student dashboard: TDMC/2026/0154 (PIN 1234).');
}

const hashPass = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');

if (db.prepare('SELECT COUNT(*) AS n FROM teachers').get().n === 0) {
  const addT = (id, name, subject, pw) => {
    const salt = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT INTO teachers (teacher_id, name, subject, pass_hash, salt) VALUES (?,?,?,?,?)')
      .run(id, name, subject, hashPass(pw, salt), salt);
  };
  addT('T001', 'Anita Sharma', 'Mathematics', 'teach@123');
  addT('T002', 'Rakesh Verma', 'Science', 'teach@123');
  addT('T003', 'Pooja Singh', 'English', 'teach@123');
  console.log('Seeded demo teacher accounts T001 / T002 / T003 (password: teach@123) — replace with real accounts via POST /api/admin/teachers.');
}

/* seed dataset on first run */
const count = db.prepare('SELECT COUNT(*) AS n FROM assignments').get().n;
if (count === 0) {
  const seedA = db.prepare(
    'INSERT INTO assignments (class, subject, title, description, due_date) VALUES (?,?,?,?,?)'
  );
  [
    ['VI-A','Mathematics','Worksheet: Whole Numbers (Ch. 2)','Solve Q1–Q15 of the worksheet shared in class. Show all steps.','2026-08-05'],
    ['VI-A','EVS / Science','Diagram: Parts of a Plant','Draw and label a flowering plant on A4 sheet. Colour neatly.','2026-08-08'],
    ['VII-A','Science','Notebook work: Nutrition in Plants','Complete Q/A of Chapter 1 in your science notebook.','2026-08-06'],
    ['VII-A','English','Paragraph: My School Fountain','Write a 120-word descriptive paragraph in your own words.','2026-08-09'],
    ['VIII-A','Mathematics','Exercise 3.2: Understanding Quadrilaterals','Solve all questions in your maths copy.','2026-08-07'],
    ['IX-A','Physics','Numericals: Motion (Ch. 8)','Solve the 10 numericals dictated in class with proper units.','2026-08-06'],
    ['IX-A','Biology','Lab record: Onion Peel Slide','Complete the practical record with a labelled diagram.','2026-08-10'],
    ['X-A','Chemistry','Balancing Chemical Equations','Balance the 20 equations from the worksheet. Board-pattern practice.','2026-08-05'],
    ['X-A','Social Science','Map work: Nationalism in India','Mark the given locations on the political map of India.','2026-08-11'],
    ['XI-Sci','Physics','Assignment: Units & Measurements','Solve the HOTS questions shared on the e-learn portal.','2026-08-08'],
    ['XI-Sci','Chemistry','Mole Concept problem set','Complete problem set 2; upload clear photos of your solutions.','2026-08-12'],
    ['XII-Sci','Biology','Diagram sheet: Human Reproduction','Practice the 5 board-important diagrams; upload as one PDF.','2026-08-07'],
    ['XII-Sci','Physics','Derivations: Electrostatics','Write the listed derivations neatly; these are board favourites.','2026-08-10']
  ].forEach(r => seedA.run(...r));

  const seedN = db.prepare('INSERT INTO notices (day, month, title, body, tag) VALUES (?,?,?,?,?)');
  [
    ['01','AUG','Admissions 2026-27 open','Registration forms available at the school office, 9 AM – 2 PM on all working days.','NEW'],
    ['15','AUG','Independence Day celebration','Flag hoisting at 8:00 AM followed by cultural programme. All students in school uniform.','IMPORTANT'],
    ['05','SEP',"Teachers' Day programme",'Special assembly organised by the students of Classes XI & XII.',''],
    ['14','FEB',"Founder's Day",'Annual function, prize distribution and tribute to Late Sri Tilak Dhari Singh.','']
  ].forEach(r => seedN.run(...r));
  console.log('Database seeded with starter assignments and notices.');
}

/* ---------------- file storage ---------------- */
const ALLOWED = ['application/pdf','image/jpeg','image/png','image/webp'];
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase().replace(/[^.\w]/g,'');
    cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + safeExt);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 10 }, // 15 MB per file, max 10 files
  fileFilter: (req, file, cb) =>
    ALLOWED.includes(file.mimetype) ? cb(null, true)
      : cb(new Error('Only PDF, JPG, PNG or WEBP files are allowed.'))
});

/* ---------------- app ---------------- */
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const requireAdmin = (req, res, next) => {
  if (req.headers['x-admin-key'] === ADMIN_KEY) return next();
  res.status(401).json({ error: 'Unauthorized — invalid admin key.' });
};

/* ---- public API ---- */

// classes list
app.get('/api/classes', (req, res) => {
  const rows = db.prepare('SELECT DISTINCT class FROM assignments ORDER BY class').all();
  res.json(rows.map(r => r.class));
});

// assignments for a class
app.get('/api/assignments', (req, res) => {
  const cls = req.query.class;
  if (!cls) return res.status(400).json({ error: 'class query parameter required' });
  const rows = db.prepare(
    'SELECT id, subject, title, description, due_date FROM assignments WHERE class = ? ORDER BY due_date'
  ).all(cls);
  res.json(rows);
});

// submit assignment with files
app.post('/api/submissions', (req, res) => {
  upload.array('files')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    const { assignment_id, student_name, class: cls } = req.body;
    const reg_no = String(req.body.reg_no || '').trim().toUpperCase();
    if (!assignment_id || !student_name || !cls || !reg_no)
      return res.status(400).json({ error: 'assignment_id, reg_no, student_name and class are required.' });
    if (!/^[A-Z0-9\/\-]{3,20}$/.test(reg_no))
      return res.status(400).json({ error: 'Registration number must be 3-20 letters/digits (/, - allowed).' });
    if (!req.files || !req.files.length)
      return res.status(400).json({ error: 'Attach at least one photo or PDF.' });
    const a = db.prepare('SELECT id FROM assignments WHERE id = ?').get(assignment_id);
    if (!a) return res.status(404).json({ error: 'Assignment not found.' });

    // registration number is the student's unique identity (primary key)
    db.prepare(`INSERT INTO students (reg_no, name, class) VALUES (?,?,?)
                ON CONFLICT(reg_no) DO UPDATE SET name=excluded.name, class=excluded.class`)
      .run(reg_no, student_name.trim(), cls);

    const sub = db.prepare(
      'INSERT INTO submissions (assignment_id, reg_no, student_name, class) VALUES (?,?,?,?)'
    ).run(assignment_id, reg_no, student_name.trim(), cls);
    const insFile = db.prepare(
      'INSERT INTO submission_files (submission_id, original_name, stored_name, mime, size) VALUES (?,?,?,?,?)'
    );
    req.files.forEach(f =>
      insFile.run(sub.lastInsertRowid, f.originalname, f.filename, f.mimetype, f.size)
    );
    res.json({ ok: true, submission_id: Number(sub.lastInsertRowid), files: req.files.length });
  });
});

// enquiries
app.post('/api/enquiries', (req, res) => {
  const { name, phone, message } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'name and phone are required.' });
  db.prepare('INSERT INTO enquiries (name, phone, message) VALUES (?,?,?)')
    .run(String(name).trim(), String(phone).trim(), String(message || '').trim());
  res.json({ ok: true });
});

// notices
app.get('/api/notices', (req, res) => {
  res.json(db.prepare('SELECT day, month, title, body, tag FROM notices ORDER BY id DESC LIMIT 12').all());
});

// individual student dashboard: attendance, fees, marks, remarks
app.get('/api/student/profile', (req, res) => {
  const reg = String(req.query.reg_no || '').trim().toUpperCase();
  const pin = String(req.query.pin || '').trim();
  if (!reg) return res.status(400).json({ error: 'reg_no is required.' });
  const st = db.prepare('SELECT reg_no, name, class, pin FROM students WHERE reg_no = ?').get(reg);
  if (!st) return res.status(404).json({ error: 'No records found for this registration number yet. Contact the school office.' });
  if (st.pin && st.pin !== pin)
    return res.status(401).json({ error: 'pin_required', message: 'Enter your Portal PIN (issued by the office) to view attendance and fee details.' });
  const attendance = db.prepare('SELECT month, working_days, present_days FROM attendance WHERE reg_no = ? ORDER BY month').all(reg);
  const fees = db.prepare('SELECT item, amount, due_date, status, paid_on FROM fees WHERE reg_no = ? ORDER BY id').all(reg);
  const marks = db.prepare('SELECT exam, subject, marks, max_marks FROM marks WHERE reg_no = ? ORDER BY id').all(reg);
  const remarks = db.prepare('SELECT note, by_whom, created_at FROM remarks WHERE reg_no = ? ORDER BY id DESC LIMIT 10').all(reg);
  const wd = attendance.reduce((a,r)=>a+r.working_days,0), pd = attendance.reduce((a,r)=>a+r.present_days,0);
  const pending = fees.filter(f=>f.status!=='Paid').reduce((a,f)=>a+f.amount,0);
  res.json({ student: { reg_no: st.reg_no, name: st.name, class: st.class },
             attendance, fees, marks, remarks,
             summary: { working_days: wd, present_days: pd,
                        attendance_pct: wd ? Math.round(pd*1000/wd)/10 : null,
                        fee_pending: pending } });
});

/* ---- teachers' portal API (send header  X-Teacher-Token) ---- */

const requireTeacher = (req, res, next) => {
  const t = req.headers['x-teacher-token'];
  const sess = t && db.prepare('SELECT teacher_id FROM teacher_sessions WHERE token = ?').get(t);
  if (!sess) return res.status(401).json({ error: 'Session expired — please sign in again.' });
  req.teacherId = sess.teacher_id;
  next();
};

app.post('/api/teacher/login', (req, res) => {
  const { teacher_id, password } = req.body || {};
  if (!teacher_id || !password) return res.status(400).json({ error: 'Teacher ID and password are required.' });
  const t = db.prepare('SELECT * FROM teachers WHERE teacher_id = ?').get(String(teacher_id).trim().toUpperCase());
  if (!t) return res.status(401).json({ error: 'Invalid teacher ID or password.' });
  const tryHash = hashPass(password, t.salt);
  const ok = crypto.timingSafeEqual(Buffer.from(tryHash, 'hex'), Buffer.from(t.pass_hash, 'hex'));
  if (!ok) return res.status(401).json({ error: 'Invalid teacher ID or password.' });
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO teacher_sessions (token, teacher_id) VALUES (?,?)').run(token, t.teacher_id);
  res.json({ token, teacher_id: t.teacher_id, name: t.name, subject: t.subject });
});

app.post('/api/teacher/logout', requireTeacher, (req, res) => {
  db.prepare('DELETE FROM teacher_sessions WHERE token = ?').run(req.headers['x-teacher-token']);
  res.json({ ok: true });
});

app.post('/api/teacher/assignments', requireTeacher, (req, res) => {
  const { class: cls, subject, title, description, due_date } = req.body || {};
  if (!cls || !subject || !title) return res.status(400).json({ error: 'class, subject and title are required.' });
  const r = db.prepare(
    'INSERT INTO assignments (class, subject, title, description, due_date, posted_by) VALUES (?,?,?,?,?,?)'
  ).run(cls, subject, title, description || '', due_date || '', req.teacherId);
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});

app.get('/api/teacher/submissions', requireTeacher, (req, res) => {
  const cls = req.query.class;
  let rows;
  if (cls) {
    rows = db.prepare(`
      SELECT s.id, s.reg_no, s.student_name, s.class, s.submitted_at, a.subject, a.title
      FROM submissions s JOIN assignments a ON a.id = s.assignment_id
      WHERE s.class = ? ORDER BY s.id DESC LIMIT 200`).all(cls);
  } else {
    rows = db.prepare(`
      SELECT s.id, s.reg_no, s.student_name, s.class, s.submitted_at, a.subject, a.title
      FROM submissions s JOIN assignments a ON a.id = s.assignment_id
      ORDER BY s.id DESC LIMIT 200`).all();
  }
  const files = db.prepare('SELECT submission_id, original_name, stored_name, size FROM submission_files').all();
  const byId = {};
  files.forEach(f => { (byId[f.submission_id] ||= []).push(f); });
  res.json(rows.map(r => ({ ...r, files: byId[r.id] || [] })));
});

app.get('/api/teacher/files/:stored', requireTeacher, (req, res) => {
  const f = db.prepare('SELECT original_name, stored_name FROM submission_files WHERE stored_name = ?')
    .get(req.params.stored);
  if (!f) return res.status(404).json({ error: 'File not found.' });
  res.download(path.join(UPLOAD_DIR, f.stored_name), f.original_name);
});

/* ---- admin API (send header  X-Admin-Key: <ADMIN_KEY>) ---- */

app.post('/api/admin/assignments', requireAdmin, (req, res) => {
  const { class: cls, subject, title, description, due_date } = req.body || {};
  if (!cls || !subject || !title) return res.status(400).json({ error: 'class, subject and title are required.' });
  const r = db.prepare(
    'INSERT INTO assignments (class, subject, title, description, due_date) VALUES (?,?,?,?,?)'
  ).run(cls, subject, title, description || '', due_date || '');
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});

app.delete('/api/admin/assignments/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM assignments WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/submissions', requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT s.id, s.reg_no, s.student_name, s.class, s.submitted_at,
           a.subject, a.title
    FROM submissions s JOIN assignments a ON a.id = s.assignment_id
    ORDER BY s.id DESC LIMIT 200
  `).all();
  const files = db.prepare('SELECT submission_id, original_name, stored_name, size FROM submission_files').all();
  const byId = {};
  files.forEach(f => { (byId[f.submission_id] ||= []).push(f); });
  res.json(rows.map(r => ({ ...r, files: byId[r.id] || [] })));
});

app.get('/api/admin/enquiries', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM enquiries ORDER BY id DESC LIMIT 200').all());
});

app.post('/api/admin/teachers', requireAdmin, (req, res) => {
  const { teacher_id, name, subject, password } = req.body || {};
  if (!teacher_id || !name || !password) return res.status(400).json({ error: 'teacher_id, name and password are required.' });
  const salt = crypto.randomBytes(8).toString('hex');
  db.prepare(`INSERT INTO teachers (teacher_id, name, subject, pass_hash, salt) VALUES (?,?,?,?,?)
              ON CONFLICT(teacher_id) DO UPDATE SET name=excluded.name, subject=excluded.subject, pass_hash=excluded.pass_hash, salt=excluded.salt`)
    .run(String(teacher_id).trim().toUpperCase(), name, subject || '', hashPass(password, salt), salt);
  res.json({ ok: true });
});

app.post('/api/admin/notices', requireAdmin, (req, res) => {
  const { day, month, title, body, tag } = req.body || {};
  if (!day || !month || !title) return res.status(400).json({ error: 'day, month and title are required.' });
  db.prepare('INSERT INTO notices (day, month, title, body, tag) VALUES (?,?,?,?,?)')
    .run(day, month, title, body || '', tag || '');
  res.json({ ok: true });
});

app.post('/api/admin/attendance', requireAdmin, (req, res) => {
  const { reg_no, month, working_days, present_days } = req.body || {};
  if (!reg_no || !month || working_days == null || present_days == null)
    return res.status(400).json({ error: 'reg_no, month (YYYY-MM), working_days and present_days are required.' });
  db.prepare(`INSERT INTO attendance (reg_no, month, working_days, present_days) VALUES (?,?,?,?)
              ON CONFLICT(reg_no, month) DO UPDATE SET working_days=excluded.working_days, present_days=excluded.present_days`)
    .run(String(reg_no).trim().toUpperCase(), month, Number(working_days), Number(present_days));
  res.json({ ok: true });
});

app.post('/api/admin/fees', requireAdmin, (req, res) => {
  const { reg_no, item, amount, due_date, status, paid_on } = req.body || {};
  if (!reg_no || !item || amount == null) return res.status(400).json({ error: 'reg_no, item and amount are required.' });
  db.prepare('INSERT INTO fees (reg_no, item, amount, due_date, status, paid_on) VALUES (?,?,?,?,?,?)')
    .run(String(reg_no).trim().toUpperCase(), item, Number(amount), due_date || '', status || 'Pending', paid_on || '');
  res.json({ ok: true });
});

app.post('/api/admin/marks', requireAdmin, (req, res) => {
  const { reg_no, exam, subject, marks, max_marks } = req.body || {};
  if (!reg_no || !exam || !subject || marks == null || max_marks == null)
    return res.status(400).json({ error: 'reg_no, exam, subject, marks and max_marks are required.' });
  db.prepare('INSERT INTO marks (reg_no, exam, subject, marks, max_marks) VALUES (?,?,?,?,?)')
    .run(String(reg_no).trim().toUpperCase(), exam, subject, Number(marks), Number(max_marks));
  res.json({ ok: true });
});

app.post('/api/admin/remarks', requireAdmin, (req, res) => {
  const { reg_no, note, by_whom } = req.body || {};
  if (!reg_no || !note) return res.status(400).json({ error: 'reg_no and note are required.' });
  db.prepare('INSERT INTO remarks (reg_no, note, by_whom) VALUES (?,?,?)')
    .run(String(reg_no).trim().toUpperCase(), note, by_whom || '');
  res.json({ ok: true });
});

app.post('/api/admin/student', requireAdmin, (req, res) => {
  const { reg_no, name, class: cls, pin } = req.body || {};
  if (!reg_no || !name || !cls) return res.status(400).json({ error: 'reg_no, name and class are required.' });
  db.prepare(`INSERT INTO students (reg_no, name, class, pin) VALUES (?,?,?,?)
              ON CONFLICT(reg_no) DO UPDATE SET name=excluded.name, class=excluded.class, pin=COALESCE(excluded.pin, students.pin)`)
    .run(String(reg_no).trim().toUpperCase(), name, cls, pin || null);
  res.json({ ok: true });
});

// download a submitted file (admin only)
app.get('/api/admin/files/:stored', requireAdmin, (req, res) => {
  const f = db.prepare('SELECT original_name, stored_name FROM submission_files WHERE stored_name = ?')
    .get(req.params.stored);
  if (!f) return res.status(404).json({ error: 'File not found.' });
  res.download(path.join(UPLOAD_DIR, f.stored_name), f.original_name);
});

app.listen(PORT, () =>
  console.log(`TDMC website running →  http://localhost:${PORT}\nAdmin panel        →  http://localhost:${PORT}/admin.html`)
);
