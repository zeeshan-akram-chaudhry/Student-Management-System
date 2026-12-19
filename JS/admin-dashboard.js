const dashboardContent = document.getElementById("page-content");
let dashboardData;
let adminOptions = { students: [], teachers: [], courses: [], classes: [], grades: [] };

function escapeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function money(value) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value || 0);
}

function showNotice(message, type = "success") {
    const notice = document.getElementById("dashboard-notice");
    if (!notice) return;
    notice.textContent = message;
    notice.className = `notice notice-${type}`;
    window.setTimeout(() => {
        notice.textContent = "";
        notice.className = "notice";
    }, 3500);
}

function lineChart(data, field, color, suffix = "") {
    if (!data.length || data.every(item => Number(item[field]) === 0)) {
        return `<div class="chart-empty">No records yet. Add data to populate this chart.</div>`;
    }

    const width = 620;
    const height = 190;
    const left = 34;
    const right = 12;
    const top = 14;
    const bottom = 28;
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const max = Math.max(1, ...data.map(item => Number(item[field])));
    const points = data.map((item, index) => {
        const x = left + (data.length === 1 ? chartWidth / 2 : (index * chartWidth) / (data.length - 1));
        const y = top + chartHeight - (Number(item[field]) / max) * chartHeight;
        return { x, y, label: item.label };
    });
    const path = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
    const grid = [0, 0.5, 1].map(fraction => {
        const y = top + chartHeight * fraction;
        return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#edf0f6" stroke-dasharray="3 4"/>`;
    }).join("");
    const dots = points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="3" fill="#fff" stroke="${color}" stroke-width="2"/>`).join("");
    const labels = points.map(point => `<text x="${point.x}" y="${height - 7}" text-anchor="middle" fill="#9aa4b6" font-size="10">${escapeText(point.label)}</text>`).join("");
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Chart">
        ${grid}<path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}${labels}<text x="${left}" y="10" fill="#94a0b4" font-size="9">0${suffix}</text>
    </svg>`;
}

function barChart(data, field) {
    if (!data.length || data.every(item => Number(item[field]) === 0)) {
        return `<div class="chart-empty">No records yet. Add data to populate this chart.</div>`;
    }
    const width = 620;
    const height = 190;
    const baseY = 152;
    const max = Math.max(1, ...data.map(item => Number(item[field])));
    const slot = 560 / data.length;
    const bars = data.map((item, index) => {
        const barHeight = Math.max(2, (Number(item[field]) / max) * 112);
        const x = 35 + index * slot + slot * 0.23;
        return `<rect x="${x}" y="${baseY - barHeight}" width="${slot * 0.54}" height="${barHeight}" rx="5" fill="#6657f2"/>
            <text x="${x + slot * 0.27}" y="174" text-anchor="middle" fill="#9aa4b6" font-size="10">${escapeText(item.label)}</text>
            <text x="${x + slot * 0.27}" y="${baseY - barHeight - 7}" text-anchor="middle" fill="#66718a" font-size="9">${Number(item[field])}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Enrollment by month">
        <line x1="25" y1="${baseY}" x2="610" y2="${baseY}" stroke="#edf0f6"/>${bars}
    </svg>`;
}

function performanceChart(data) {
    const groups = [
        { label: "Excellent", value: data.excellent, color: "#5146e9" },
        { label: "Good", value: data.good, color: "#3978f6" },
        { label: "Average", value: data.average, color: "#8b5cf6" },
        { label: "Below average", value: data.belowAverage, color: "#dce2ed" }
    ];
    const total = groups.reduce((sum, group) => sum + Number(group.value), 0);
    if (!total) return `<div class="chart-empty">No student performance records yet.</div>`;
    const circumference = 2 * Math.PI * 43;
    let offset = 0;
    const arcs = groups.map(group => {
        const length = (Number(group.value) / total) * circumference;
        const arc = `<circle cx="70" cy="70" r="43" fill="none" stroke="${group.color}" stroke-width="15"
            stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}"
            transform="rotate(-90 70 70)"/>`;
        offset += length;
        return arc;
    }).join("");
    const legend = groups.map(group => `
        <div class="performance-row"><span><i class="legend-dot" style="background:${group.color}"></i>${group.label}</span>
        <strong>${group.value}</strong></div>`).join("");
    return `<div class="performance-chart"><svg viewBox="0 0 140 140" role="img" aria-label="Student GPA distribution">
        ${arcs}<text x="70" y="67" text-anchor="middle" fill="#1c2740" font-size="18" font-weight="700">${total}</text>
        <text x="70" y="83" text-anchor="middle" fill="#919bb0" font-size="8">STUDENTS</text></svg><div class="performance-legend">${legend}</div></div>`;
}

function feeChart(data) {
    if (!data.length || data.every(item => Number(item.collected) === 0 && Number(item.pending) === 0)) {
        return `<div class="chart-empty">No fee records yet.</div>`;
    }
    const max = Math.max(1, ...data.map(item => Number(item.collected) + Number(item.pending)));
    const slot = 560 / data.length;
    const bars = data.map((item, index) => {
        const x = 35 + index * slot + slot * 0.22;
        const collectedHeight = (Number(item.collected) / max) * 118;
        const pendingHeight = (Number(item.pending) / max) * 118;
        return `<rect x="${x}" y="${150 - collectedHeight}" width="${slot * 0.56}" height="${collectedHeight}" rx="3" fill="#635bfa"/>
            <rect x="${x}" y="${150 - collectedHeight - pendingHeight}" width="${slot * 0.56}" height="${pendingHeight}" rx="3" fill="#c6bdff"/>
            <text x="${x + slot * 0.28}" y="173" text-anchor="middle" fill="#9aa4b6" font-size="10">${escapeText(item.label)}</text>`;
    }).join("");
    return `<svg viewBox="0 0 620 190" role="img" aria-label="Fee collection by month">
        <line x1="25" y1="150" x2="610" y2="150" stroke="#edf0f6"/>${bars}
    </svg>`;
}

function renderDashboard() {
    const stats = dashboardData.stats;
    const date = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const cards = [
        ["♙", "Total students", stats.totalStudents, "Registered student profiles"],
        ["♧", "Active teachers", stats.activeTeachers, "Registered teacher profiles"],
        ["▤", "Courses", stats.courses, "Courses in the system"],
        ["▦", "Attendance", `${stats.attendanceRate}%`, "Based on recorded attendance"],
        ["▱", "Pending fees", money(stats.pendingFees), "Unpaid recorded fees"],
        ["◷", "Graduation rate", `${stats.graduationRate}%`, "Students completing all credits"]
    ];

    dashboardContent.innerHTML = `
        <div class="page-heading">
            <div><h1>Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${escapeText(window.eduFlowDashboard.user.name)} 👋</h1>
            <p>Here's what's happening in your institution today.</p></div>
            <span class="date-pill">▣ &nbsp;${date}</span>
        </div>
        <div id="dashboard-notice" class="notice" role="status"></div>
        <section class="stats-grid">${cards.map(card => `
            <article class="stat-card"><div class="stat-card-top"><span class="stat-icon">${card[0]}</span></div>
            <div class="stat-label">${card[1]}</div><div class="stat-value">${card[2]}</div><div class="stat-note">${card[3]}</div></article>`).join("")}</section>

        <section class="dashboard-grid">
            <article class="panel"><div class="panel-heading"><div><h2>Attendance overview</h2><p>Daily attendance recorded over the last week</p></div><span class="chart-legend"><span><i class="legend-dot" style="background:#5146e9"></i>Present / late</span></span></div>
                <div class="chart">${lineChart(dashboardData.attendance, "rate", "#5146e9", "%")}</div></article>
            <article class="panel"><div class="panel-heading"><div><h2>Student enrollment</h2><p>New student profiles over the last six months</p></div></div>
                <div class="chart">${barChart(dashboardData.enrollment, "count")}</div></article>
            <article class="panel"><div class="panel-heading"><div><h2>Performance distribution</h2><p>Current GPA ranges across students</p></div></div>
                ${performanceChart(dashboardData.performance)}</article>
            <article class="panel"><div class="panel-heading"><div><h2>Fee collection</h2><p>Recorded payments and outstanding balances</p></div>
                <span class="chart-legend"><span><i class="legend-dot" style="background:#635bfa"></i>Collected</span><span><i class="legend-dot" style="background:#c6bdff"></i>Pending</span></span></div>
                <div class="chart">${feeChart(dashboardData.feesByMonth)}</div></article>
            <article class="panel"><div class="panel-heading"><div><h2>Recent activity</h2><p>Latest management updates</p></div></div>
                <div class="activity-list">${dashboardData.recentActivity.length ? dashboardData.recentActivity.map(activity => `
                    <div class="activity-item"><span class="activity-dot"></span><div><strong>${escapeText(activity.summary)}</strong><small>${escapeText(activity.createdAt)}</small></div></div>`).join("") : `<div class="empty-state">Activity will appear here when records are added.</div>`}</div></article>
            <article class="panel"><div class="panel-heading"><div><h2>Upcoming classes</h2><p>Classes added by the administrator</p></div><a class="text-link" href="admin-dashboard.html#classes">Manage</a></div>
                <div class="upcoming-list">${dashboardData.upcomingClasses.length ? dashboardData.upcomingClasses.map(item => `
                    <div class="upcoming-item"><strong>${escapeText(item.course_name)} · ${escapeText(item.name)}</strong><small>${escapeText(item.schedule || "Schedule not set")} · ${escapeText(item.room || "Room not set")}</small></div>`).join("") : `<div class="empty-state">No classes added yet.</div>`}</div></article>
        </section>

        <section class="panel quick-actions"><div class="panel-heading"><div><h2>Quick management actions</h2><p>Add records to populate dashboard metrics and charts.</p></div></div>
            <div class="button-row">
                <button class="button" data-action="add-student">＋ Add student</button>
                <button class="button" data-action="add-teacher">＋ Add teacher</button>
                <button class="button" data-action="add-course">＋ Create course</button>
                <button class="button" data-action="add-class">▦ Create class</button>
                <a class="button" href="teacher-attendance.html">✓ Mark attendance</a>
                <button class="button" data-action="record-fee">＋ Record fee</button>
                <button class="button" data-action="add-grade">＋ Add grade</button>
            </div></section>

        <section class="management-grid">
            <article class="panel" id="courses"><div class="panel-heading"><div><h2>Courses</h2><p>Manage the course catalog</p></div><button class="button button-small" data-action="add-course">＋ Add course</button></div><div id="course-list" class="empty-state">Loading courses…</div></article>
            <article class="panel" id="classes"><div class="panel-heading"><div><h2>Classes</h2><p>Assign teachers and enrolled students</p></div><button class="button button-small" data-action="add-class">＋ Add class</button></div><div id="class-list" class="empty-state">Loading classes…</div></article>
            <article class="panel" id="fees"><div class="panel-heading"><div><h2>Fee records</h2><p>Unpaid balances are included in the dashboard total</p></div><button class="button button-small" data-action="record-fee">＋ Add fee</button></div><div id="fee-list" class="empty-state">Loading fee records…</div></article>
            <article class="panel" id="grades"><div class="panel-heading"><div><h2>Student grades</h2><p>Manage each student's result by subject and semester</p></div><button class="button button-small" data-action="add-grade">＋ Add grade</button></div><div id="grade-list" class="empty-state">Loading grades…</div></article>
        </section>
    `;
    loadManagementLists();
    if (window.location.hash) {
        requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
    }
}

async function loadManagementLists() {
    try {
        const [courses, classes, students, teachers, fees, grades] = await Promise.all([
            window.eduFlowDashboard.api("/api/admin/courses"),
            window.eduFlowDashboard.api("/api/admin/classes"),
            window.eduFlowDashboard.api("/api/admin/students"),
            window.eduFlowDashboard.api("/api/admin/teachers"),
            window.eduFlowDashboard.api("/api/admin/fees"),
            window.eduFlowDashboard.api("/api/admin/grades")
        ]);
        adminOptions = {
            students: students.students,
            teachers: teachers.teachers,
            courses: courses.courses,
            classes: classes.classes,
            grades: grades.grades
        };
        renderTable("course-list", ["Code", "Course", "Credits", "Classes", ""], courses.courses.map(course => [
            course.code, course.name, course.credits, course.classes,
            `<button class="button button-small" data-edit-course="${course.id}">Edit</button>
            <button class="button button-small button-danger" data-delete-course="${course.id}">Delete</button>`
        ]));
        renderTable("class-list", ["Class", "Course", "Teacher", "Students", ""], classes.classes.map(classItem => [
            classItem.name, `${classItem.course_code} · ${classItem.course_name}`, classItem.teacher_name,
            classItem.student_count,
            `<button class="button button-small" data-edit-class="${classItem.id}">Edit</button>
            <button class="button button-small button-danger" data-delete-class="${classItem.id}">Delete</button>`
        ]));
        renderTable("fee-list", ["Student", "Roll no.", "Amount", "Paid", "Due"], fees.fees.map(fee => [
            fee.student_name, fee.roll_number, money(fee.amount), money(fee.paid_amount), fee.due_date || "—"
        ]));
        renderTable("grade-list", ["Student", "Subject", "Semester", "Grade", "Points", ""], grades.grades.map(grade => [
            `${grade.roll_number} · ${grade.student_name}`,
            `${grade.course_code} · ${grade.course_name}`,
            grade.semester,
            grade.letter_grade,
            Number(grade.numeric_grade).toFixed(2),
            `<button class="button button-small" data-edit-grade="${grade.id}">Edit</button>
            <button class="button button-small button-danger" data-delete-grade="${grade.id}">Delete</button>`
        ]));
    } catch (error) {
        showNotice(error.message, "error");
    }
}

function renderTable(targetId, headings, rows) {
    const target = document.getElementById(targetId);
    if (!target) return;
    if (!rows.length) {
        target.className = "empty-state";
        target.textContent = "Nothing added yet.";
        return;
    }
    target.className = "table-wrap";
    target.innerHTML = `<table class="data-table"><thead><tr>${headings.map(item => `<th>${escapeText(item)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${String(cell).startsWith("<button") ? cell : escapeText(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function formField(label, name, type = "text", required = false, value = "", options = {}) {
    const requiredAttr = required ? "required" : "";
    if (type === "select") {
        const list = options.values || [];
        return `<div class="field${options.full ? " field-full" : ""}"><label for="${name}">${label}</label><select id="${name}" name="${name}" ${requiredAttr}>
            ${options.placeholder ? `<option value="">${options.placeholder}</option>` : ""}
            ${list.map(option => `<option value="${escapeText(option.value)}" ${String(option.value) === String(options.selected ?? value) ? "selected" : ""}>${escapeText(option.label)}</option>`).join("")}</select></div>`;
    }
    if (type === "multiselect") {
        const list = options.values || [];
        return `<div class="field field-full"><label for="${name}">${label}</label><select id="${name}" name="${name}" multiple size="4">
            ${list.map(option => `<option value="${escapeText(option.value)}" ${(options.selected || []).map(String).includes(String(option.value)) ? "selected" : ""}>${escapeText(option.label)}</option>`).join("")}</select></div>`;
    }
    return `<div class="field${options.full ? " field-full" : ""}"><label for="${name}">${label}</label>
        <input id="${name}" name="${name}" type="${type}" value="${escapeText(value)}" ${requiredAttr} ${options.min !== undefined ? `min="${options.min}"` : ""} ${options.max !== undefined ? `max="${options.max}"` : ""} ${options.step ? `step="${options.step}"` : ""}></div>`;
}

function openModal(title, formHtml, onSubmit) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${escapeText(title)}">
        <div class="modal-head"><h2>${escapeText(title)}</h2><button class="icon-button" type="button" aria-label="Close">×</button></div>
        <form class="form-grid">${formHtml}<div class="field field-full form-actions"><button class="button" type="button" data-cancel>Cancel</button><button class="button button-primary" type="submit">Save</button></div></form></section>`;
    document.body.append(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector(".icon-button").addEventListener("click", close);
    backdrop.querySelector("[data-cancel]").addEventListener("click", close);
    backdrop.addEventListener("click", event => {
        if (event.target === backdrop) close();
    });
    backdrop.querySelector("form").addEventListener("submit", async event => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const data = Object.fromEntries(formData.entries());
        const classSelect = event.currentTarget.elements.classIds;
        if (classSelect) data.classIds = Array.from(classSelect.selectedOptions).map(option => Number(option.value));
        try {
            await onSubmit(data);
            close();
            await refreshDashboard();
            showNotice("Changes saved successfully.");
        } catch (error) {
            const notice = backdrop.querySelector(".modal .notice");
            if (notice) notice.textContent = error.message;
            else {
                const message = document.createElement("div");
                message.className = "notice notice-error field-full";
                message.textContent = error.message;
                backdrop.querySelector("form").prepend(message);
            }
        }
    });
}

function openStudentForm() {
    const classes = adminOptions.classes.map(item => ({ value: item.id, label: `${item.course_code} · ${item.name}` }));
    openModal("Add student", `
        ${formField("Full name", "name", "text", true)}
        ${formField("Roll number", "rollNumber", "text", true)}
        ${formField("Program", "program", "text", true)}
        ${formField("Semester", "semester", "text", true)}
        ${formField("Date of birth", "dateOfBirth", "date")}
        ${formField("Gender", "gender")}
        ${formField("GPA", "gpa", "number", false, "0", { min: 0, max: 4, step: "0.01" })}
        ${formField("Credits completed", "creditsCompleted", "number", false, "0", { min: 0 })}
        ${formField("Total credits", "totalCredits", "number", false, "136", { min: 1 })}
        ${formField("Address", "address", "text", false, "", { full: true })}
        ${formField("Enroll in classes (Ctrl/Cmd-click to select multiple)", "classIds", "multiselect", false, "", { values: classes })}
    `, data => window.eduFlowDashboard.api("/api/admin/students", { method: "POST", body: JSON.stringify(data) }));
}

function openTeacherForm() {
    openModal("Add teacher", `
        ${formField("Full name", "name", "text", true)}
        ${formField("Employee ID", "employeeId", "text", true)}
        ${formField("Department", "department", "text", true)}
        ${formField("Title", "title")}
        ${formField("Rating (0–5)", "rating", "number", false, "0", { min: 0, max: 5, step: "0.1" })}
    `, data => window.eduFlowDashboard.api("/api/admin/teachers", { method: "POST", body: JSON.stringify(data) }));
}

function openCourseForm(courseId = null) {
    const course = adminOptions.courses.find(item => item.id === courseId) || {};
    openModal(courseId ? "Edit course" : "Create course", `
        ${formField("Course code", "code", "text", true, course.code)}
        ${formField("Course name", "name", "text", true, course.name)}
        ${formField("Credits", "credits", "number", true, course.credits ?? "3", { min: 1, max: 12 })}
    `, data => window.eduFlowDashboard.api(
        courseId ? `/api/admin/courses/${courseId}` : "/api/admin/courses",
        { method: courseId ? "PUT" : "POST", body: JSON.stringify(data) }
    ));
}

function openClassForm(classId = null) {
    if (!adminOptions.teachers.some(item => item.email)) {
        showNotice("Teachers must create an account with their employee ID before they can be assigned to a class.", "error");
        return;
    }
    const classItem = adminOptions.classes.find(item => item.id === classId) || {};
    openModal(classId ? "Edit class" : "Create class", `
        ${formField("Class / section", "name", "text", true, classItem.name)}
        ${formField("Course", "courseId", "select", true, classItem.course_id || "", { placeholder: "Select course", values: adminOptions.courses.map(item => ({ value: item.id, label: `${item.code} · ${item.name}` })) })}
        ${formField("Assigned teacher", "teacherEmail", "select", true, classItem.teacher_email || "", { placeholder: "Select teacher", values: adminOptions.teachers.filter(item => item.email).map(item => ({ value: item.email, label: `${item.name} · ${item.employee_id}` })) })}
        ${formField("Schedule", "schedule", "text", false, classItem.schedule)}
        ${formField("Room", "room", "text", false, classItem.room)}
    `, data => window.eduFlowDashboard.api(
        classId ? `/api/admin/classes/${classId}` : "/api/admin/classes",
        { method: classId ? "PUT" : "POST", body: JSON.stringify(data) }
    ));
}

function openFeeForm() {
    if (!adminOptions.students.length) {
        showNotice("Add a student before recording a fee.", "error");
        return;
    }
    openModal("Record student fee", `
        ${formField("Student", "studentId", "select", true, "", { placeholder: "Select student", values: adminOptions.students.map(item => ({ value: item.id, label: `${item.roll_number} · ${item.name}` })) })}
        ${formField("Amount", "amount", "number", true, "", { min: 0, step: "0.01" })}
        ${formField("Paid amount", "paidAmount", "number", true, "0", { min: 0, step: "0.01" })}
        ${formField("Due date", "dueDate", "date")}
    `, data => window.eduFlowDashboard.api(`/api/admin/students/${data.studentId}/fees`, {
        method: "POST",
        body: JSON.stringify({ amount: Number(data.amount), paidAmount: Number(data.paidAmount), dueDate: data.dueDate })
    }));
}

function openGradeForm(gradeId = null) {
    if (!adminOptions.students.length || !adminOptions.courses.length) {
        showNotice("Add at least one student and one course before recording a grade.", "error");
        return;
    }
    const grade = adminOptions.grades.find(item => item.id === gradeId) || {};
    openModal(gradeId ? "Edit student grade" : "Add student grade", `
        ${formField("Student", "studentId", "select", true, grade.student_id || "", { placeholder: "Select student", values: adminOptions.students.map(item => ({ value: item.id, label: `${item.roll_number} · ${item.name}` })) })}
        ${formField("Subject", "courseId", "select", true, grade.course_id || "", { placeholder: "Select subject", values: adminOptions.courses.map(item => ({ value: item.id, label: `${item.code} · ${item.name}` })) })}
        ${formField("Semester", "semester", "text", true, grade.semester)}
        ${formField("Letter grade", "letterGrade", "select", true, grade.letter_grade || "", { placeholder: "Select grade", values: ["A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"].map(value => ({ value, label: value })) })}
        ${formField("GPA points", "numericGrade", "number", true, grade.numeric_grade ?? "", { min: 0, max: 4, step: "0.01" })}
    `, data => window.eduFlowDashboard.api(gradeId ? `/api/admin/grades/${gradeId}` : "/api/admin/grades", {
        method: gradeId ? "PUT" : "POST",
        body: JSON.stringify({
            ...data,
            studentId: Number(data.studentId),
            courseId: Number(data.courseId),
            numericGrade: Number(data.numericGrade)
        })
    }));
}

async function refreshDashboard() {
    const data = await window.eduFlowDashboard.api("/api/admin/dashboard");
    dashboardData = data;
    renderDashboard();
}

document.addEventListener("eduflow:dashboard-ready", async () => {
    try {
        await refreshDashboard();
    } catch (error) {
        dashboardContent.innerHTML = `<div class="notice notice-error">${escapeText(error.message)}</div>`;
    }
});

document.addEventListener("click", async event => {
    const action = event.target.closest("[data-action]");
    if (action) {
        const handlers = {
            "add-student": openStudentForm,
            "add-teacher": openTeacherForm,
            "add-course": openCourseForm,
            "add-class": openClassForm,
            "record-fee": openFeeForm,
            "add-grade": openGradeForm
        };
        handlers[action.dataset.action]?.();
        return;
    }

    const deleteCourse = event.target.closest("[data-delete-course]");
    const deleteClass = event.target.closest("[data-delete-class]");
    const editCourse = event.target.closest("[data-edit-course]");
    const editClass = event.target.closest("[data-edit-class]");
    const editGrade = event.target.closest("[data-edit-grade]");
    const deleteGrade = event.target.closest("[data-delete-grade]");
    if (editGrade) {
        openGradeForm(Number(editGrade.dataset.editGrade));
        return;
    }
    if (deleteGrade) {
        if (!window.confirm("Delete this student's grade for the selected subject and semester?")) return;
        try {
            await window.eduFlowDashboard.api(`/api/admin/grades/${deleteGrade.dataset.deleteGrade}`, { method: "DELETE" });
            await refreshDashboard();
            showNotice("Student grade deleted.");
        } catch (error) {
            showNotice(error.message, "error");
        }
        return;
    }
    if (editCourse) {
        openCourseForm(Number(editCourse.dataset.editCourse));
        return;
    }
    if (editClass) {
        openClassForm(Number(editClass.dataset.editClass));
        return;
    }
    if (deleteCourse || deleteClass) {
        const target = deleteCourse || deleteClass;
        const endpoint = deleteCourse ? `/api/admin/courses/${target.dataset.deleteCourse}` : `/api/admin/classes/${target.dataset.deleteClass}`;
        if (!window.confirm("Delete this record? Related enrollments or attendance may also be removed.")) return;
        try {
            await window.eduFlowDashboard.api(endpoint, { method: "DELETE" });
            await refreshDashboard();
            showNotice("Record deleted.");
        } catch (error) {
            showNotice(error.message, "error");
        }
    }
});
