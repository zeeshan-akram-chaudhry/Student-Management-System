const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const databasePath = process.env.EDUFLOW_DB_FILE || path.join(__dirname, "data", "eduflow.sqlite");
const dataDirectory = path.dirname(databasePath);
fs.mkdirSync(dataDirectory, { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY,
        roll_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL DEFAULT '',
        program TEXT NOT NULL DEFAULT '',
        semester TEXT NOT NULL DEFAULT '',
        date_of_birth TEXT NOT NULL DEFAULT '',
        gender TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        gpa REAL NOT NULL DEFAULT 0 CHECK (gpa >= 0 AND gpa <= 4),
        credits_completed INTEGER NOT NULL DEFAULT 0 CHECK (credits_completed >= 0),
        total_credits INTEGER NOT NULL DEFAULT 136 CHECK (total_credits >= 0),
        status TEXT NOT NULL DEFAULT 'Active',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teachers (
        id INTEGER PRIMARY KEY,
        employee_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL DEFAULT '',
        department TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        rating REAL NOT NULL DEFAULT 0 CHECK (rating >= 0 AND rating <= 5),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        credits INTEGER NOT NULL DEFAULT 3 CHECK (credits > 0),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classes (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        teacher_email TEXT NOT NULL COLLATE NOCASE REFERENCES teachers(email) ON DELETE CASCADE ON UPDATE CASCADE,
        schedule TEXT NOT NULL DEFAULT '',
        room TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (name, course_id)
    );

    CREATE TABLE IF NOT EXISTS student_classes (
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        PRIMARY KEY (student_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        attendance_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
        marked_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (student_id, class_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS grades (
        id INTEGER PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        semester TEXT NOT NULL,
        letter_grade TEXT NOT NULL,
        numeric_grade REAL NOT NULL CHECK (numeric_grade >= 0 AND numeric_grade <= 4),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (student_id, course_id, semester)
    );

    CREATE TABLE IF NOT EXISTS fees (
        id INTEGER PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        amount REAL NOT NULL CHECK (amount >= 0),
        paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= amount),
        due_date TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS verification_codes (
        email TEXT PRIMARY KEY COLLATE NOCASE,
        code TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        resend_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS activities (
        id INTEGER PRIMARY KEY,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(attendance_date);
    CREATE INDEX IF NOT EXISTS idx_student_classes_class ON student_classes(class_id);
`);

function rebuildTable(table, migrationSql, columns) {
    db.pragma("foreign_keys = OFF");
    try {
        db.exec("BEGIN IMMEDIATE");
        try {
            db.exec(migrationSql);
            const columnList = columns.join(", ");
            db.exec(`INSERT INTO ${table}_migration (${columnList}) SELECT ${columnList} FROM ${table}`);
            db.exec(`DROP TABLE ${table}`);
            db.exec(`ALTER TABLE ${table}_migration RENAME TO ${table}`);
            db.exec("COMMIT");
        } catch (error) {
            if (db.inTransaction) db.exec("ROLLBACK");
            throw error;
        }
    } finally {
        db.pragma("foreign_keys = ON");
    }
}

function allowUnlinkedProfileEmail(table, migrationSql, columns) {
    const emailColumn = db.pragma(`table_info(${table})`).find(column => column.name === "email");
    if (!emailColumn || emailColumn.notnull === 0) return;
    rebuildTable(table, migrationSql, columns);
}

allowUnlinkedProfileEmail("students", `
    CREATE TABLE students_migration (
        id INTEGER PRIMARY KEY,
        roll_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        email TEXT UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL DEFAULT '',
        program TEXT NOT NULL DEFAULT '',
        semester TEXT NOT NULL DEFAULT '',
        date_of_birth TEXT NOT NULL DEFAULT '',
        gender TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        gpa REAL NOT NULL DEFAULT 0 CHECK (gpa >= 0 AND gpa <= 4),
        credits_completed INTEGER NOT NULL DEFAULT 0 CHECK (credits_completed >= 0),
        total_credits INTEGER NOT NULL DEFAULT 136 CHECK (total_credits >= 0),
        status TEXT NOT NULL DEFAULT 'Active',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
`, [
    "id", "roll_number", "name", "email", "phone", "program", "semester", "date_of_birth",
    "gender", "address", "gpa", "credits_completed", "total_credits", "status", "created_at"
]);

allowUnlinkedProfileEmail("teachers", `
    CREATE TABLE teachers_migration (
        id INTEGER PRIMARY KEY,
        employee_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        email TEXT UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL DEFAULT '',
        department TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        rating REAL NOT NULL DEFAULT 0 CHECK (rating >= 0 AND rating <= 5),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
`, [
    "id", "employee_id", "name", "email", "phone", "department", "title", "rating", "created_at"
]);

const teacherForeignKey = db.pragma("foreign_key_list(classes)")
    .find(key => key.from === "teacher_email");
if (teacherForeignKey && teacherForeignKey.on_update !== "CASCADE") {
    rebuildTable("classes", `
        CREATE TABLE classes_migration (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
            teacher_email TEXT NOT NULL COLLATE NOCASE REFERENCES teachers(email) ON DELETE CASCADE ON UPDATE CASCADE,
            schedule TEXT NOT NULL DEFAULT '',
            room TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (name, course_id)
        )
    `, ["id", "name", "course_id", "teacher_email", "schedule", "room", "created_at"]);
}

module.exports = db;
