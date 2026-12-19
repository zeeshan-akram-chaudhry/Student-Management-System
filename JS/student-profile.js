const studentContent = document.getElementById("page-content");
let studentClassOptions = [];

function studentEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function studentField(label, name, type = "text", required = false, value = "", options = {}) {
    const requiredText = required ? "required" : "";
    if (type === "select") {
        return `<div class="field${options.full ? " field-full" : ""}"><label for="${name}">${label}</label><select name="${name}" id="${name}" ${requiredText}>
            ${options.values.map(item => `<option value="${studentEscape(item.value)}">${studentEscape(item.label)}</option>`).join("")}</select></div>`;
    }
    if (type === "multiselect") {
        return `<div class="field field-full"><label for="${name}">${label}</label><select name="${name}" id="${name}" multiple size="4">
            ${options.values.map(item => `<option value="${studentEscape(item.value)}">${studentEscape(item.label)}</option>`).join("")}</select></div>`;
    }
    return `<div class="field${options.full ? " field-full" : ""}"><label for="${name}">${label}</label>
        <input name="${name}" id="${name}" type="${type}" value="${studentEscape(value)}" ${requiredText}
        ${options.min !== undefined ? `min="${options.min}"` : ""} ${options.max !== undefined ? `max="${options.max}"` : ""} ${options.step ? `step="${options.step}"` : ""}></div>`;
}

function showStudentNotice(message, error = false) {
    const node = document.getElementById("student-notice");
    if (!node) return;
    node.textContent = message;
    node.className = `notice ${error ? "notice-error" : "notice-success"}`;
}

async function loadAdminStudents(search = "") {
    const result = await window.eduFlowDashboard.api(`/api/admin/students?search=${encodeURIComponent(search)}`);
    const target = document.getElementById("student-table");
    if (!result.students.length) {
        target.innerHTML = `<div class="empty-state">No student records yet. Add a student to get started.</div>`;
        return;
    }
    target.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr>
        <th>Student</th><th>Roll no.</th><th>Program</th><th>Semester</th><th>GPA</th><th>Courses</th><th>Status</th><th>Actions</th>
        </tr></thead><tbody>${result.students.map(student => `<tr>
            <td><strong>${studentEscape(student.name)}</strong><br><span class="muted-cell">${studentEscape(student.email)}</span></td>
            <td>${studentEscape(student.roll_number)}</td><td>${studentEscape(student.program)}</td>
            <td>${studentEscape(student.semester)}</td><td>${Number(student.gpa).toFixed(2)}</td>
            <td>${student.active_courses}</td><td><span class="status-pill">${studentEscape(student.status)}</span></td>
            <td><div class="table-actions"><button class="button button-small" data-edit-student="${student.id}">Edit</button>
            <button class="button button-small button-danger" data-delete-student="${student.id}">Delete</button></div></td>
        </tr>`).join("")}</tbody></table></div>`;
}

async function openStudentEditor(studentId = null) {
    const [details, classResult] = await Promise.all([
        studentId
            ? window.eduFlowDashboard.api(`/api/admin/students/${studentId}`)
            : Promise.resolve({ student: {}, classIds: [] }),
        window.eduFlowDashboard.api("/api/admin/classes")
    ]);
    studentClassOptions = classResult.classes;
    const student = details.student;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${studentId ? "Edit" : "Add"} student">
        <div class="modal-head"><h2>${studentId ? "Edit student" : "Add student"}</h2><button class="icon-button" type="button" aria-label="Close">×</button></div>
        <form class="form-grid">
            ${studentField("Full name", "name", "text", true, student.name)}
            ${studentField("Roll number", "rollNumber", "text", true, student.roll_number)}
            ${studentField("Email", "email", "email", true, student.email)}
            ${studentField("Phone", "phone", "tel", false, student.phone)}
            ${studentField("Program", "program", "text", true, student.program)}
            ${studentField("Semester", "semester", "text", true, student.semester)}
            ${studentField("Date of birth", "dateOfBirth", "date", false, student.date_of_birth)}
            ${studentField("Gender", "gender", "text", false, student.gender)}
            ${studentField("GPA", "gpa", "number", false, student.gpa ?? 0, { min: 0, max: 4, step: "0.01" })}
            ${studentField("Credits completed", "creditsCompleted", "number", false, student.credits_completed ?? 0, { min: 0 })}
            ${studentField("Total credits", "totalCredits", "number", false, student.total_credits ?? 136, { min: 1 })}
            ${studentField("Status", "status", "select", true, "", { values: ["Active", "On leave", "Graduated"].map(value => ({ value, label: value })) })}
            ${studentField("Address", "address", "text", false, student.address, { full: true })}
            ${studentField("Enrolled classes", "classIds", "multiselect", false, "", { values: classResult.classes.map(item => ({ value: item.id, label: `${item.course_code} · ${item.name}` })) })}
            <div class="field field-full form-actions"><button type="button" class="button" data-close>Cancel</button>
                <button type="submit" class="button button-primary">Save student</button></div>
            <div class="field field-full" id="student-modal-error" role="status"></div>
        </form></section>`;
    document.body.append(backdrop);
    if (studentId) {
        const statusSelect = backdrop.querySelector('[name="status"]');
        statusSelect.value = student.status;
        const classSelect = backdrop.querySelector('[name="classIds"]');
        details.classIds.forEach(id => {
            const option = Array.from(classSelect.options).find(item => Number(item.value) === id);
            if (option) option.selected = true;
        });
    }
    const close = () => backdrop.remove();
    backdrop.querySelector(".icon-button").addEventListener("click", close);
    backdrop.querySelector("[data-close]").addEventListener("click", close);
    backdrop.addEventListener("click", event => {
        if (event.target === backdrop) close();
    });
    backdrop.querySelector("form").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form).entries());
        data.classIds = Array.from(form.elements.classIds.selectedOptions).map(option => Number(option.value));
        data.gpa = Number(data.gpa);
        data.creditsCompleted = Number(data.creditsCompleted);
        data.totalCredits = Number(data.totalCredits);
        try {
            await window.eduFlowDashboard.api(
                studentId ? `/api/admin/students/${studentId}` : "/api/admin/students",
                { method: studentId ? "PUT" : "POST", body: JSON.stringify(data) }
            );
            close();
            await loadAdminStudents(document.getElementById("student-search").value);
            showStudentNotice("Student record saved.");
        } catch (error) {
            backdrop.querySelector("#student-modal-error").innerHTML = `<div class="notice notice-error">${studentEscape(error.message)}</div>`;
        }
    });
}

async function renderAdminStudentManager() {
    studentContent.innerHTML = `
        <div class="page-heading"><div><div class="eyebrow">Admin management</div><h1>Students</h1>
        <p>Manage student profiles, class enrollment, academic details, and status.</p></div>
        <button class="button button-primary" id="add-student">＋ Add student</button></div>
        <div id="student-notice" class="notice" role="status"></div>
        <section class="panel"><div class="panel-heading"><div><h2>Student directory</h2><p>Student profiles are linked to login accounts by email address.</p></div>
            <label class="table-search"><span>⌕</span><input id="student-search" type="search" placeholder="Search students..."></label></div>
            <div id="student-table" class="empty-state">Loading students…</div></section>`;
    await loadAdminStudents();
    document.getElementById("add-student").addEventListener("click", () => openStudentEditor().catch(error => showStudentNotice(error.message, true)));
    let timer;
    document.getElementById("student-search").addEventListener("input", event => {
        clearTimeout(timer);
        timer = setTimeout(() => loadAdminStudents(event.target.value).catch(error => showStudentNotice(error.message, true)), 180);
    });
    studentContent.addEventListener("click", async event => {
        const edit = event.target.closest("[data-edit-student]");
        const remove = event.target.closest("[data-delete-student]");
        if (edit) openStudentEditor(Number(edit.dataset.editStudent)).catch(error => showStudentNotice(error.message, true));
        if (remove && window.confirm("Delete this student and their enrollments, attendance, grades, and fees?")) {
            try {
                await window.eduFlowDashboard.api(`/api/admin/students/${remove.dataset.deleteStudent}`, { method: "DELETE" });
                await loadAdminStudents(document.getElementById("student-search").value);
                showStudentNotice("Student record deleted.");
            } catch (error) {
                showStudentNotice(error.message, true);
            }
        }
    });
}

function lineChart(grades) {
    if (!grades.length) return `<div class="chart-empty">Grades will appear here when an administrator records them.</div>`;
    const points = grades.map((grade, index) => {
        const x = 35 + (index * 520) / Math.max(1, grades.length - 1);
        const y = 155 - (Number(grade.numeric_grade) / 4) * 112;
        return { x, y, label: grade.semester };
    });
    const line = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
    const dots = points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="4" fill="white" stroke="#5146e9" stroke-width="2"/>
        <text x="${point.x}" y="178" text-anchor="middle" fill="#929db1" font-size="9">${studentEscape(point.label)}</text>`).join("");
    const grid = [0, 1, 2, 3, 4].map(value => `<line x1="30" y1="${155 - value * 28}" x2="570" y2="${155 - value * 28}" stroke="#edf0f5" stroke-dasharray="3 4"/>`).join("");
    return `<svg viewBox="0 0 600 190" role="img" aria-label="Student GPA by course">${grid}<path d="${line}" fill="none" stroke="#5146e9" stroke-width="3"/>${dots}</svg>`;
}

function renderStudentProfile(data) {
    const student = data.student;
    studentContent.innerHTML = `
        <div class="profile-banner panel">
            <span class="profile-avatar">${studentEscape(student.name.slice(0, 2).toUpperCase())}</span>
            <div class="profile-meta"><h2>${studentEscape(student.name)} <span class="status-pill">${studentEscape(student.status)}</span></h2>
                <p>Student ID: ${studentEscape(student.roll_number)} · ${studentEscape(student.program)} — ${studentEscape(student.semester)}</p></div>
        </div>
        <section class="profile-stats">
            <article class="profile-stat"><span>GPA</span><strong>${Number(student.gpa).toFixed(2)} / 4.00</strong></article>
            <article class="profile-stat"><span>Attendance</span><strong>${data.attendanceRate}%</strong></article>
            <article class="profile-stat"><span>Credits completed</span><strong>${student.credits_completed} / ${student.total_credits}</strong></article>
            <article class="profile-stat"><span>Active courses</span><strong>${data.courses.length}</strong></article>
        </section>
        <div class="profile-tabs"><a class="active" href="#overview">Overview</a><a href="#academic">Academic</a><a href="#courses">Courses</a><a href="#grades">Grades</a></div>
        <section class="profile-columns" id="overview">
            <article class="panel" id="academic"><div class="panel-heading"><div><h2>Academic performance</h2><p>Recorded grade points by course and semester</p></div></div>
                <div class="chart">${lineChart(data.grades)}</div></article>
            <article class="panel"><div class="panel-heading"><div><h2>Personal information</h2><p>Read-only student profile</p></div></div>
                <div class="detail-list">
                    <div class="detail-item"><span>Email</span><strong>${studentEscape(student.email)}</strong></div>
                    <div class="detail-item"><span>Phone</span><strong>${studentEscape(student.phone || "—")}</strong></div>
                    <div class="detail-item"><span>Date of birth</span><strong>${studentEscape(student.date_of_birth || "—")}</strong></div>
                    <div class="detail-item"><span>Gender</span><strong>${studentEscape(student.gender || "—")}</strong></div>
                    <div class="detail-item field-full"><span>Address</span><strong>${studentEscape(student.address || "—")}</strong></div>
                </div></article>
        </section>
        <section class="panel profile-section" id="courses"><div class="panel-heading"><div><h2>Current courses</h2><p>Classes assigned to this student</p></div></div>
            ${data.courses.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Course</th><th>Class</th><th>Instructor</th><th>Credits</th></tr></thead><tbody>
                ${data.courses.map(course => `<tr><td>${studentEscape(course.code)} · ${studentEscape(course.name)}</td><td>${studentEscape(course.class_name)}</td><td>${studentEscape(course.teacher_name)}</td><td>${course.credits}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No classes have been assigned yet.</div>`}
        </section>
        <section class="panel profile-section" id="grades"><div class="panel-heading"><div><h2>Grades</h2><p>Academic results recorded by the administrator</p></div></div>
            ${data.grades.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Course</th><th>Semester</th><th>Grade</th><th>Points</th></tr></thead><tbody>
                ${data.grades.map(grade => `<tr><td>${studentEscape(grade.course_name)}</td><td>${studentEscape(grade.semester)}</td><td>${studentEscape(grade.letter_grade)}</td><td>${Number(grade.numeric_grade).toFixed(2)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No grades have been recorded yet.</div>`}
        </section>
        <p class="readonly-note">Your profile is read-only. Contact the administrator to request changes.</p>
    `;
}

async function renderStudentGate() {
    studentContent.innerHTML = `
        <div class="page-heading"><div><div class="eyebrow">Student portal</div><h1>Verify your student profile</h1>
        <p>Enter your roll number to open the profile associated with your account.</p></div></div>
        <section class="panel identity-panel"><form id="student-identity-form" class="form-grid">
            ${studentField("Roll number", "rollNumber", "text", true, "", { full: true })}
            <div class="field field-full"><button class="button button-primary" type="submit">View my profile</button></div>
            <div class="field field-full" id="identity-error" role="status"></div>
        </form></section>`;
    document.getElementById("student-identity-form").addEventListener("submit", async event => {
        event.preventDefault();
        const rollNumber = new FormData(event.currentTarget).get("rollNumber");
        const errorTarget = document.getElementById("identity-error");
        try {
            renderStudentProfile(await window.eduFlowDashboard.api(`/api/student/profile?rollNumber=${encodeURIComponent(rollNumber)}`));
        } catch (error) {
            errorTarget.innerHTML = `<div class="notice notice-error">${studentEscape(error.message)}</div>`;
        }
    });
}

document.addEventListener("eduflow:dashboard-ready", () => {
    if (window.eduFlowDashboard.user.role === "admin") {
        renderAdminStudentManager().catch(error => {
            studentContent.innerHTML = `<div class="notice notice-error">${studentEscape(error.message)}</div>`;
        });
    } else {
        renderStudentGate();
    }
});
