function registerDashboardRoutes(app, { db, requireAuth, requireRole, logActivity }) {
    const adminOnly = [requireAuth, requireRole("admin")];
    const teacherOrAdmin = [requireAuth, requireRole("admin", "teacher")];

    function cleanText(value) {
        return typeof value === "string" ? value.trim() : "";
    }

    function cleanEmail(value) {
        return cleanText(value).toLowerCase();
    }

    function numberOr(value, fallback = 0) {
        const number = Number(value);
        return Number.isFinite(number) ? number : fallback;
    }

    function getGradePayload(body) {
        return {
            studentId: Number(body.studentId),
            courseId: Number(body.courseId),
            semester: cleanText(body.semester),
            letterGrade: cleanText(body.letterGrade),
            numericGrade: numberOr(body.numericGrade, -1)
        };
    }

    function validateGrade(grade) {
        return Number.isInteger(grade.studentId) && grade.studentId > 0 &&
            Number.isInteger(grade.courseId) && grade.courseId > 0 &&
            grade.semester && ["A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"].includes(grade.letterGrade) &&
            grade.numericGrade >= 0 && grade.numericGrade <= 4;
    }

    function recalculateStudentGpa(studentId) {
        const average = db.prepare("SELECT AVG(numeric_grade) AS average FROM grades WHERE student_id = ?").get(studentId);
        db.prepare("UPDATE students SET gpa = ? WHERE id = ?").run(average.average || 0, studentId);
    }

    function listIds(value) {
        if (!Array.isArray(value)) return [];
        return [...new Set(value.map(Number).filter(id => Number.isInteger(id) && id > 0))];
    }

    function isUniqueError(error) {
        return error && error.code && error.code.startsWith("SQLITE_CONSTRAINT");
    }

    function sendConflictOrError(res, error, message) {
        if (isUniqueError(error)) {
            return res.status(409).json({ message });
        }
        console.error("Dashboard database operation failed:", error);
        return res.status(500).json({ message: "Could not save the requested changes" });
    }

    function getStudentPayload(body) {
        return {
            rollNumber: cleanText(body.rollNumber),
            name: cleanText(body.name),
            email: cleanEmail(body.email),
            phone: cleanText(body.phone),
            program: cleanText(body.program),
            semester: cleanText(body.semester),
            dateOfBirth: cleanText(body.dateOfBirth),
            gender: cleanText(body.gender),
            address: cleanText(body.address),
            gpa: numberOr(body.gpa),
            creditsCompleted: numberOr(body.creditsCompleted),
            totalCredits: numberOr(body.totalCredits, 136),
            status: cleanText(body.status) || "Active",
            classIds: listIds(body.classIds)
        };
    }

    function validateStudent(student) {
        return student.rollNumber && student.name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email) &&
            student.program && student.semester && student.gpa >= 0 && student.gpa <= 4 &&
            student.creditsCompleted >= 0 && student.totalCredits >= student.creditsCompleted &&
            ["Active", "On leave", "Graduated"].includes(student.status);
    }

    function getTeacherPayload(body) {
        return {
            employeeId: cleanText(body.employeeId),
            name: cleanText(body.name),
            email: cleanEmail(body.email),
            phone: cleanText(body.phone),
            department: cleanText(body.department),
            title: cleanText(body.title),
            rating: numberOr(body.rating)
        };
    }

    function validateTeacher(teacher) {
        return teacher.employeeId && teacher.name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(teacher.email) &&
            teacher.department && teacher.rating >= 0 && teacher.rating <= 5;
    }

    function requireTeacherIdentity(req, res) {
        if (req.user.role === "teacher" && !req.session.teacherVerified) {
            res.status(403).json({ message: "Verify your employee ID before continuing" });
            return false;
        }
        return true;
    }

    function getClassForUser(req, classId) {
        if (req.user.role === "admin") {
            return db.prepare("SELECT * FROM classes WHERE id = ?").get(classId);
        }
        return db.prepare("SELECT * FROM classes WHERE id = ? AND teacher_email = ?").get(classId, req.user.email);
    }

    app.get("/api/admin/dashboard", ...adminOnly, (req, res) => {
        const totalStudents = db.prepare("SELECT COUNT(*) AS count FROM students").get().count;
        const activeTeachers = db.prepare("SELECT COUNT(*) AS count FROM teachers").get().count;
        const courseCount = db.prepare("SELECT COUNT(*) AS count FROM courses").get().count;
        const classCount = db.prepare("SELECT COUNT(*) AS count FROM classes").get().count;
        const attendanceStats = db.prepare(`
            SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
            FROM attendance
        `).get();
        const attendanceRate = attendanceStats.total
            ? Math.round((attendanceStats.attended / attendanceStats.total) * 1000) / 10
            : 0;
        const fees = db.prepare("SELECT COALESCE(SUM(amount - paid_amount), 0) AS pending FROM fees").get();
        const graduated = db.prepare(`
            SELECT COUNT(*) AS count FROM students
            WHERE total_credits > 0 AND credits_completed >= total_credits
        `).get().count;
        const graduationRate = totalStudents ? Math.round((graduated / totalStudents) * 1000) / 10 : 0;

        const enrollmentRows = db.prepare(`
            SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS count
            FROM students
            WHERE created_at >= date('now', '-5 months', 'start of month')
            GROUP BY month
        `).all();
        const enrollmentMap = new Map(enrollmentRows.map(row => [row.month, row.count]));
        const enrollment = [];
        for (let offset = 5; offset >= 0; offset--) {
            const date = new Date();
            date.setDate(1);
            date.setMonth(date.getMonth() - offset);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
            enrollment.push({
                label: date.toLocaleString("en", { month: "short" }),
                count: enrollmentMap.get(key) || 0
            });
        }

        const attendanceRows = db.prepare(`
            SELECT attendance_date AS date,
                COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
            FROM attendance
            WHERE attendance_date >= date('now', '-6 days')
            GROUP BY attendance_date
        `).all();
        const attendanceMap = new Map(attendanceRows.map(row => [row.date, row]));
        const attendance = [];
        for (let offset = 6; offset >= 0; offset--) {
            const date = new Date();
            date.setDate(date.getDate() - offset);
            const key = date.toISOString().slice(0, 10);
            const row = attendanceMap.get(key);
            attendance.push({
                label: date.toLocaleString("en", { weekday: "short" }),
                rate: row && row.total ? Math.round((row.attended / row.total) * 100) : 0
            });
        }

        const performance = db.prepare(`
            SELECT
                SUM(CASE WHEN gpa >= 3.5 THEN 1 ELSE 0 END) AS excellent,
                SUM(CASE WHEN gpa >= 3 AND gpa < 3.5 THEN 1 ELSE 0 END) AS good,
                SUM(CASE WHEN gpa >= 2 AND gpa < 3 THEN 1 ELSE 0 END) AS average,
                SUM(CASE WHEN gpa < 2 THEN 1 ELSE 0 END) AS belowAverage
            FROM students
        `).get();

        const feeRows = db.prepare(`
            SELECT strftime('%Y-%m', created_at) AS month,
                SUM(paid_amount) AS collected,
                SUM(amount - paid_amount) AS pending
            FROM fees
            WHERE created_at >= date('now', '-5 months', 'start of month')
            GROUP BY month
        `).all();
        const feeMap = new Map(feeRows.map(row => [row.month, row]));
        const feesByMonth = enrollment.map((month, index) => {
            const date = new Date();
            date.setDate(1);
            date.setMonth(date.getMonth() - (5 - index));
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
            const row = feeMap.get(key);
            return { label: month.label, collected: row ? row.collected : 0, pending: row ? row.pending : 0 };
        });

        const upcomingClasses = db.prepare(`
            SELECT classes.id, classes.name, classes.schedule, classes.room,
                courses.name AS course_name, teachers.name AS teacher_name
            FROM classes
            JOIN courses ON courses.id = classes.course_id
            JOIN teachers ON teachers.email = classes.teacher_email
            ORDER BY classes.schedule
            LIMIT 5
        `).all();

        res.json({
            stats: {
                totalStudents,
                activeTeachers,
                courses: courseCount,
                classes: classCount,
                attendanceRate,
                pendingFees: fees.pending,
                graduationRate
            },
            enrollment,
            attendance,
            performance: {
                excellent: performance.excellent || 0,
                good: performance.good || 0,
                average: performance.average || 0,
                belowAverage: performance.belowAverage || 0
            },
            feesByMonth,
            recentActivity: db.prepare("SELECT summary, created_at AS createdAt FROM activities ORDER BY id DESC LIMIT 6").all(),
            upcomingClasses
        });
    });

    app.get("/api/admin/students", ...adminOnly, (req, res) => {
        const search = `%${cleanText(req.query.search)}%`;
        const students = db.prepare(`
            SELECT students.*,
                COUNT(DISTINCT student_classes.class_id) AS active_courses
            FROM students
            LEFT JOIN student_classes ON student_classes.student_id = students.id
            WHERE students.name LIKE ? OR students.email LIKE ? OR students.roll_number LIKE ?
            GROUP BY students.id
            ORDER BY students.name COLLATE NOCASE
        `).all(search, search, search);
        res.json({ students });
    });

    app.get("/api/admin/students/:id", ...adminOnly, (req, res) => {
        const student = db.prepare("SELECT * FROM students WHERE id = ?").get(Number(req.params.id));
        if (!student) return res.status(404).json({ message: "Student not found" });
        const classIds = db.prepare("SELECT class_id FROM student_classes WHERE student_id = ?").all(student.id)
            .map(item => item.class_id);
        res.json({ student, classIds });
    });

    app.post("/api/admin/students", ...adminOnly, (req, res) => {
        const student = getStudentPayload(req.body);
        if (!validateStudent(student)) {
            return res.status(400).json({ message: "Provide valid student details, including GPA and credit totals." });
        }
        try {
            const createStudent = db.transaction(() => {
                const result = db.prepare(`
                    INSERT INTO students (
                        roll_number, name, email, phone, program, semester, date_of_birth,
                        gender, address, gpa, credits_completed, total_credits, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `).run(
                    student.rollNumber, student.name, student.email, student.phone, student.program,
                    student.semester, student.dateOfBirth, student.gender, student.address, student.gpa,
                    student.creditsCompleted, student.totalCredits, student.status
                );
                const studentId = result.lastInsertRowid;
                const enroll = db.prepare("INSERT INTO student_classes (student_id, class_id) VALUES (?, ?)");
                student.classIds.forEach(classId => enroll.run(studentId, classId));
                return studentId;
            });
            const id = createStudent();
            logActivity(`Added student ${student.name} (${student.rollNumber})`);
            res.status(201).json({ id });
        } catch (error) {
            sendConflictOrError(res, error, "Student email or roll number already exists, or a class is invalid.");
        }
    });

    app.put("/api/admin/students/:id", ...adminOnly, (req, res) => {
        const id = Number(req.params.id);
        const student = getStudentPayload(req.body);
        if (!Number.isInteger(id) || id < 1 || !validateStudent(student)) {
            return res.status(400).json({ message: "Provide valid student details." });
        }
        try {
            const updateStudent = db.transaction(() => {
                const result = db.prepare(`
                    UPDATE students SET
                        roll_number = ?, name = ?, email = ?, phone = ?, program = ?, semester = ?,
                        date_of_birth = ?, gender = ?, address = ?, gpa = ?, credits_completed = ?,
                        total_credits = ?, status = ?
                    WHERE id = ?
                `).run(
                    student.rollNumber, student.name, student.email, student.phone, student.program,
                    student.semester, student.dateOfBirth, student.gender, student.address, student.gpa,
                    student.creditsCompleted, student.totalCredits, student.status, id
                );
                if (!result.changes) return false;
                db.prepare("DELETE FROM student_classes WHERE student_id = ?").run(id);
                const enroll = db.prepare("INSERT INTO student_classes (student_id, class_id) VALUES (?, ?)");
                student.classIds.forEach(classId => enroll.run(id, classId));
                return true;
            });
            if (!updateStudent()) return res.status(404).json({ message: "Student not found" });
            logActivity(`Updated student ${student.name} (${student.rollNumber})`);
            res.json({ message: "Student updated" });
        } catch (error) {
            sendConflictOrError(res, error, "Student email or roll number already exists, or a class is invalid.");
        }
    });

    app.delete("/api/admin/students/:id", ...adminOnly, (req, res) => {
        const result = db.prepare("DELETE FROM students WHERE id = ?").run(Number(req.params.id));
        if (!result.changes) return res.status(404).json({ message: "Student not found" });
        logActivity("Removed a student record");
        res.json({ message: "Student deleted" });
    });

    app.get("/api/admin/teachers", ...adminOnly, (req, res) => {
        const search = `%${cleanText(req.query.search)}%`;
        const teachers = db.prepare(`
            SELECT teachers.*,
                COUNT(DISTINCT classes.id) AS active_courses,
                COUNT(DISTINCT student_classes.student_id) AS students
            FROM teachers
            LEFT JOIN classes ON classes.teacher_email = teachers.email
            LEFT JOIN student_classes ON student_classes.class_id = classes.id
            WHERE teachers.name LIKE ? OR teachers.email LIKE ? OR teachers.employee_id LIKE ?
            GROUP BY teachers.id
            ORDER BY teachers.name COLLATE NOCASE
        `).all(search, search, search);
        res.json({ teachers });
    });

    app.get("/api/admin/teachers/:id", ...adminOnly, (req, res) => {
        const teacher = db.prepare("SELECT * FROM teachers WHERE id = ?").get(Number(req.params.id));
        if (!teacher) return res.status(404).json({ message: "Teacher not found" });
        res.json({ teacher });
    });

    app.post("/api/admin/teachers", ...adminOnly, (req, res) => {
        const teacher = getTeacherPayload(req.body);
        if (!validateTeacher(teacher)) {
            return res.status(400).json({ message: "Provide valid teacher details." });
        }
        try {
            const result = db.prepare(`
                INSERT INTO teachers (employee_id, name, email, phone, department, title, rating)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                teacher.employeeId, teacher.name, teacher.email, teacher.phone,
                teacher.department, teacher.title, teacher.rating
            );
            logActivity(`Added teacher ${teacher.name} (${teacher.employeeId})`);
            res.status(201).json({ id: result.lastInsertRowid });
        } catch (error) {
            sendConflictOrError(res, error, "Teacher email or employee ID already exists.");
        }
    });

    app.put("/api/admin/teachers/:id", ...adminOnly, (req, res) => {
        const id = Number(req.params.id);
        const teacher = getTeacherPayload(req.body);
        if (!Number.isInteger(id) || id < 1 || !validateTeacher(teacher)) {
            return res.status(400).json({ message: "Provide valid teacher details." });
        }
        try {
            const result = db.prepare(`
                UPDATE teachers SET employee_id = ?, name = ?, email = ?, phone = ?,
                    department = ?, title = ?, rating = ?
                WHERE id = ?
            `).run(
                teacher.employeeId, teacher.name, teacher.email, teacher.phone,
                teacher.department, teacher.title, teacher.rating, id
            );
            if (!result.changes) return res.status(404).json({ message: "Teacher not found" });
            logActivity(`Updated teacher ${teacher.name} (${teacher.employeeId})`);
            res.json({ message: "Teacher updated" });
        } catch (error) {
            sendConflictOrError(res, error, "Teacher email or employee ID already exists.");
        }
    });

    app.delete("/api/admin/teachers/:id", ...adminOnly, (req, res) => {
        const result = db.prepare("DELETE FROM teachers WHERE id = ?").run(Number(req.params.id));
        if (!result.changes) return res.status(404).json({ message: "Teacher not found" });
        logActivity("Removed a teacher record");
        res.json({ message: "Teacher deleted" });
    });

    app.get("/api/admin/courses", ...adminOnly, (req, res) => {
        const courses = db.prepare(`
            SELECT courses.*, COUNT(DISTINCT classes.id) AS classes
            FROM courses LEFT JOIN classes ON classes.course_id = courses.id
            GROUP BY courses.id ORDER BY courses.name COLLATE NOCASE
        `).all();
        res.json({ courses });
    });

    app.post("/api/admin/courses", ...adminOnly, (req, res) => {
        const code = cleanText(req.body.code);
        const name = cleanText(req.body.name);
        const credits = numberOr(req.body.credits, 3);
        if (!code || !name || !Number.isInteger(credits) || credits < 1 || credits > 12) {
            return res.status(400).json({ message: "Provide a course code, name, and valid credit count." });
        }
        try {
            const result = db.prepare("INSERT INTO courses (code, name, credits) VALUES (?, ?, ?)").run(code, name, credits);
            logActivity(`Created course ${name}`);
            res.status(201).json({ id: result.lastInsertRowid });
        } catch (error) {
            sendConflictOrError(res, error, "That course code already exists.");
        }
    });

    app.put("/api/admin/courses/:id", ...adminOnly, (req, res) => {
        const code = cleanText(req.body.code);
        const name = cleanText(req.body.name);
        const credits = numberOr(req.body.credits, 3);
        if (!code || !name || !Number.isInteger(credits) || credits < 1 || credits > 12) {
            return res.status(400).json({ message: "Provide valid course details." });
        }
        try {
            const result = db.prepare("UPDATE courses SET code = ?, name = ?, credits = ? WHERE id = ?")
                .run(code, name, credits, Number(req.params.id));
            if (!result.changes) return res.status(404).json({ message: "Course not found" });
            logActivity(`Updated course ${name}`);
            res.json({ message: "Course updated" });
        } catch (error) {
            sendConflictOrError(res, error, "That course code already exists.");
        }
    });

    app.delete("/api/admin/courses/:id", ...adminOnly, (req, res) => {
        const result = db.prepare("DELETE FROM courses WHERE id = ?").run(Number(req.params.id));
        if (!result.changes) return res.status(404).json({ message: "Course not found" });
        logActivity("Removed a course");
        res.json({ message: "Course deleted" });
    });

    app.get("/api/admin/classes", ...adminOnly, (req, res) => {
        const classes = db.prepare(`
            SELECT classes.*, courses.name AS course_name, courses.code AS course_code,
                teachers.name AS teacher_name,
                COUNT(DISTINCT student_classes.student_id) AS student_count
            FROM classes
            JOIN courses ON courses.id = classes.course_id
            JOIN teachers ON teachers.email = classes.teacher_email
            LEFT JOIN student_classes ON student_classes.class_id = classes.id
            GROUP BY classes.id ORDER BY classes.name COLLATE NOCASE
        `).all();
        res.json({
            classes,
            courses: db.prepare("SELECT id, code, name FROM courses ORDER BY name").all(),
            teachers: db.prepare("SELECT email, name FROM teachers ORDER BY name").all()
        });
    });

    app.post("/api/admin/classes", ...adminOnly, (req, res) => {
        const name = cleanText(req.body.name);
        const courseId = Number(req.body.courseId);
        const teacherEmail = cleanEmail(req.body.teacherEmail);
        const schedule = cleanText(req.body.schedule);
        const room = cleanText(req.body.room);
        if (!name || !Number.isInteger(courseId) || !teacherEmail) {
            return res.status(400).json({ message: "Provide a class name, course, and assigned teacher." });
        }
        try {
            const result = db.prepare(`
                INSERT INTO classes (name, course_id, teacher_email, schedule, room)
                VALUES (?, ?, ?, ?, ?)
            `).run(name, courseId, teacherEmail, schedule, room);
            logActivity(`Created class ${name}`);
            res.status(201).json({ id: result.lastInsertRowid });
        } catch (error) {
            sendConflictOrError(res, error, "Choose an existing course and teacher; class names must be unique per course.");
        }
    });

    app.put("/api/admin/classes/:id", ...adminOnly, (req, res) => {
        const name = cleanText(req.body.name);
        const courseId = Number(req.body.courseId);
        const teacherEmail = cleanEmail(req.body.teacherEmail);
        const schedule = cleanText(req.body.schedule);
        const room = cleanText(req.body.room);
        if (!name || !Number.isInteger(courseId) || !teacherEmail) {
            return res.status(400).json({ message: "Provide valid class details." });
        }
        try {
            const result = db.prepare(`
                UPDATE classes SET name = ?, course_id = ?, teacher_email = ?, schedule = ?, room = ?
                WHERE id = ?
            `).run(name, courseId, teacherEmail, schedule, room, Number(req.params.id));
            if (!result.changes) return res.status(404).json({ message: "Class not found" });
            logActivity(`Updated class ${name}`);
            res.json({ message: "Class updated" });
        } catch (error) {
            sendConflictOrError(res, error, "Choose an existing course and teacher; class names must be unique per course.");
        }
    });

    app.delete("/api/admin/classes/:id", ...adminOnly, (req, res) => {
        const result = db.prepare("DELETE FROM classes WHERE id = ?").run(Number(req.params.id));
        if (!result.changes) return res.status(404).json({ message: "Class not found" });
        logActivity("Removed a class");
        res.json({ message: "Class deleted" });
    });

    app.post("/api/admin/students/:id/fees", ...adminOnly, (req, res) => {
        const studentId = Number(req.params.id);
        const amount = numberOr(req.body.amount, -1);
        const paidAmount = numberOr(req.body.paidAmount);
        const dueDate = cleanText(req.body.dueDate);
        if (!Number.isInteger(studentId) || amount < 0 || paidAmount < 0 || paidAmount > amount) {
            return res.status(400).json({ message: "Provide a valid fee amount and payment." });
        }
        try {
            db.prepare("INSERT INTO fees (student_id, amount, paid_amount, due_date) VALUES (?, ?, ?, ?)")
                .run(studentId, amount, paidAmount, dueDate);
            logActivity("Recorded a student fee");
            res.status(201).json({ message: "Fee recorded" });
        } catch (error) {
            sendConflictOrError(res, error, "Student not found.");
        }
    });

    app.get("/api/admin/fees", ...adminOnly, (req, res) => {
        const fees = db.prepare(`
            SELECT fees.id, fees.amount, fees.paid_amount, fees.due_date,
                students.name AS student_name, students.roll_number
            FROM fees JOIN students ON students.id = fees.student_id
            ORDER BY fees.due_date DESC, fees.id DESC
        `).all();
        res.json({ fees });
    });

    app.get("/api/admin/grades", ...adminOnly, (req, res) => {
        const grades = db.prepare(`
            SELECT grades.id, grades.student_id, grades.course_id, grades.semester,
                grades.letter_grade, grades.numeric_grade,
                students.name AS student_name, students.roll_number,
                courses.code AS course_code, courses.name AS course_name
            FROM grades
            JOIN students ON students.id = grades.student_id
            JOIN courses ON courses.id = grades.course_id
            ORDER BY students.name COLLATE NOCASE, courses.name COLLATE NOCASE, grades.semester
        `).all();
        res.json({ grades });
    });

    app.post("/api/admin/grades", ...adminOnly, (req, res) => {
        const grade = getGradePayload(req.body);
        if (!validateGrade(grade)) {
            return res.status(400).json({ message: "Provide valid grade details." });
        }
        try {
            const saveGrade = db.transaction(() => {
                db.prepare(`
                    INSERT INTO grades (student_id, course_id, semester, letter_grade, numeric_grade)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(student_id, course_id, semester) DO UPDATE SET
                        letter_grade = excluded.letter_grade,
                        numeric_grade = excluded.numeric_grade,
                        created_at = datetime('now')
                `).run(grade.studentId, grade.courseId, grade.semester, grade.letterGrade, grade.numericGrade);
                recalculateStudentGpa(grade.studentId);
                logActivity(`Recorded a grade for ${grade.semester}`);
            });
            saveGrade();
            res.json({ message: "Grade saved" });
        } catch (error) {
            sendConflictOrError(res, error, "Choose an existing student and course.");
        }
    });

    app.put("/api/admin/grades/:id", ...adminOnly, (req, res) => {
        const gradeId = Number(req.params.id);
        const grade = getGradePayload(req.body);
        if (!Number.isInteger(gradeId) || gradeId < 1 || !validateGrade(grade)) {
            return res.status(400).json({ message: "Provide valid grade details." });
        }
        try {
            const updateGrade = db.transaction(() => {
                const existing = db.prepare("SELECT student_id FROM grades WHERE id = ?").get(gradeId);
                if (!existing) return false;
                db.prepare(`
                    UPDATE grades SET student_id = ?, course_id = ?, semester = ?,
                        letter_grade = ?, numeric_grade = ?, created_at = datetime('now')
                    WHERE id = ?
                `).run(grade.studentId, grade.courseId, grade.semester, grade.letterGrade, grade.numericGrade, gradeId);
                recalculateStudentGpa(existing.student_id);
                if (existing.student_id !== grade.studentId) recalculateStudentGpa(grade.studentId);
                logActivity(`Updated a grade for ${grade.semester}`);
                return true;
            });
            if (!updateGrade()) return res.status(404).json({ message: "Grade not found" });
            res.json({ message: "Grade updated" });
        } catch (error) {
            sendConflictOrError(res, error, "Choose an existing student and course; this grade already exists for that semester.");
        }
    });

    app.delete("/api/admin/grades/:id", ...adminOnly, (req, res) => {
        const gradeId = Number(req.params.id);
        if (!Number.isInteger(gradeId) || gradeId < 1) {
            return res.status(400).json({ message: "Invalid grade record." });
        }
        const deleteGrade = db.transaction(() => {
            const existing = db.prepare("SELECT student_id FROM grades WHERE id = ?").get(gradeId);
            if (!existing) return false;
            db.prepare("DELETE FROM grades WHERE id = ?").run(gradeId);
            recalculateStudentGpa(existing.student_id);
            logActivity("Removed a student grade");
            return true;
        });
        if (!deleteGrade()) return res.status(404).json({ message: "Grade not found" });
        res.json({ message: "Grade deleted" });
    });

    app.get("/api/student/profile", requireAuth, requireRole("student"), (req, res) => {
        const rollNumber = cleanText(req.query.rollNumber);
        const student = db.prepare(`
            SELECT * FROM students WHERE email = ? AND roll_number = ? COLLATE NOCASE
        `).get(req.user.email, rollNumber);
        if (!student) return res.status(404).json({ message: "The roll number does not match your student account." });

        req.session.studentVerified = true;
        const courses = db.prepare(`
            SELECT courses.name, courses.code, courses.credits, classes.name AS class_name,
                teachers.name AS teacher_name
            FROM student_classes
            JOIN classes ON classes.id = student_classes.class_id
            JOIN courses ON courses.id = classes.course_id
            JOIN teachers ON teachers.email = classes.teacher_email
            WHERE student_classes.student_id = ?
            ORDER BY courses.name
        `).all(student.id);
        const attendance = db.prepare(`
            SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
            FROM attendance WHERE student_id = ?
        `).get(student.id);
        const grades = db.prepare(`
            SELECT grades.semester, grades.letter_grade, grades.numeric_grade,
                courses.name AS course_name
            FROM grades JOIN courses ON courses.id = grades.course_id
            WHERE grades.student_id = ? ORDER BY grades.created_at
        `).all(student.id);
        res.json({
            student,
            courses,
            grades,
            attendanceRate: attendance.total ? Math.round((attendance.attended / attendance.total) * 100) : 0
        });
    });

    app.get("/api/teacher/profile", requireAuth, requireRole("teacher"), (req, res) => {
        const employeeId = cleanText(req.query.employeeId);
        const teacher = db.prepare(`
            SELECT * FROM teachers WHERE email = ? AND employee_id = ? COLLATE NOCASE
        `).get(req.user.email, employeeId);
        if (!teacher) return res.status(404).json({ message: "The employee ID does not match your teacher account." });

        req.session.teacherVerified = true;
        const classes = db.prepare(`
            SELECT classes.id, classes.name, classes.schedule, classes.room,
                courses.name AS course_name, courses.code AS course_code,
                COUNT(DISTINCT student_classes.student_id) AS student_count
            FROM classes
            JOIN courses ON courses.id = classes.course_id
            LEFT JOIN student_classes ON student_classes.class_id = classes.id
            WHERE classes.teacher_email = ?
            GROUP BY classes.id ORDER BY classes.name
        `).all(teacher.email);
        const attendance = db.prepare(`
            SELECT COUNT(*) AS total,
                SUM(CASE WHEN attendance.status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended
            FROM attendance
            JOIN classes ON classes.id = attendance.class_id
            WHERE classes.teacher_email = ?
        `).get(teacher.email);
        res.json({
            teacher,
            classes,
            studentCount: classes.reduce((sum, item) => sum + item.student_count, 0),
            attendanceRate: attendance.total ? Math.round((attendance.attended / attendance.total) * 1000) / 10 : 0
        });
    });

    app.get("/api/attendance/classes", ...teacherOrAdmin, (req, res) => {
        if (!requireTeacherIdentity(req, res)) return;
        const classes = req.user.role === "admin"
            ? db.prepare(`
                SELECT classes.id, classes.name, classes.schedule, classes.room,
                    courses.name AS course_name, teachers.name AS teacher_name
                FROM classes JOIN courses ON courses.id = classes.course_id
                JOIN teachers ON teachers.email = classes.teacher_email ORDER BY courses.name, classes.name
            `).all()
            : db.prepare(`
                SELECT classes.id, classes.name, classes.schedule, classes.room,
                    courses.name AS course_name, teachers.name AS teacher_name
                FROM classes JOIN courses ON courses.id = classes.course_id
                JOIN teachers ON teachers.email = classes.teacher_email
                WHERE classes.teacher_email = ? ORDER BY courses.name, classes.name
            `).all(req.user.email);
        res.json({ classes });
    });

    app.get("/api/attendance/classes/:classId/roster", ...teacherOrAdmin, (req, res) => {
        if (!requireTeacherIdentity(req, res)) return;
        const classId = Number(req.params.classId);
        const classroom = getClassForUser(req, classId);
        if (!classroom) return res.status(404).json({ message: "Class not found or not assigned to you." });
        const date = cleanText(req.query.date) || new Date().toISOString().slice(0, 10);
        const students = db.prepare(`
            SELECT students.id, students.roll_number, students.name,
                attendance.status
            FROM student_classes
            JOIN students ON students.id = student_classes.student_id
            LEFT JOIN attendance ON attendance.student_id = students.id
                AND attendance.class_id = student_classes.class_id
                AND attendance.attendance_date = ?
            WHERE student_classes.class_id = ?
            ORDER BY students.name COLLATE NOCASE
        `).all(date, classId);
        res.json({ students, date, class: classroom });
    });

    app.post("/api/attendance/mark", ...teacherOrAdmin, (req, res) => {
        if (!requireTeacherIdentity(req, res)) return;
        const classId = Number(req.body.classId);
        const date = cleanText(req.body.date);
        const records = Array.isArray(req.body.records) ? req.body.records : [];
        if (!Number.isInteger(classId) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || records.length === 0) {
            return res.status(400).json({ message: "Choose a class, date, and attendance statuses." });
        }
        if (!getClassForUser(req, classId)) {
            return res.status(403).json({ message: "You cannot mark attendance for this class." });
        }
        if (records.some(record => !Number.isInteger(Number(record.studentId)) ||
            !["present", "absent", "late", "excused"].includes(record.status))) {
            return res.status(400).json({ message: "One or more attendance entries are invalid." });
        }

        try {
            const saveRecords = db.transaction(() => {
                const enrolled = db.prepare("SELECT 1 FROM student_classes WHERE student_id = ? AND class_id = ?");
                const save = db.prepare(`
                    INSERT INTO attendance (student_id, class_id, attendance_date, status, marked_by)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(student_id, class_id, attendance_date) DO UPDATE SET
                        status = excluded.status,
                        marked_by = excluded.marked_by
                `);
                for (const record of records) {
                    const studentId = Number(record.studentId);
                    if (!enrolled.get(studentId, classId)) {
                        throw new Error("Student is not enrolled in this class.");
                    }
                    save.run(studentId, classId, date, record.status, req.user.email);
                }
            });
            saveRecords();
            logActivity(`Marked attendance for ${records.length} students`);
            res.json({ message: "Attendance saved", count: records.length });
        } catch (error) {
            if (error.message === "Student is not enrolled in this class.") {
                return res.status(400).json({ message: error.message });
            }
            console.error("Attendance save failed:", error);
            res.status(500).json({ message: "Could not save attendance" });
        }
    });
}

module.exports = { registerDashboardRoutes };
