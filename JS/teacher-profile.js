const teacherContent = document.getElementById("page-content");

function teacherEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function teacherField(label, name, type = "text", required = false, value = "") {
    return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" value="${teacherEscape(value)}" ${required ? "required" : ""} ${type === "number" ? 'min="0" max="5" step="0.1"' : ""}></div>`;
}

function showTeacherNotice(message, error = false) {
    const node = document.getElementById("teacher-notice");
    if (!node) return;
    node.textContent = message;
    node.className = `notice ${error ? "notice-error" : "notice-success"}`;
}

async function loadAdminTeachers(search = "") {
    const result = await window.eduFlowDashboard.api(`/api/admin/teachers?search=${encodeURIComponent(search)}`);
    const target = document.getElementById("teacher-table");
    if (!result.teachers.length) {
        target.innerHTML = `<div class="empty-state">No teacher records yet. Add a teacher to get started.</div>`;
        return;
    }
    target.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr>
        <th>Teacher</th><th>Employee ID</th><th>Department</th><th>Courses</th><th>Students</th><th>Rating</th><th>Actions</th>
        </tr></thead><tbody>${result.teachers.map(teacher => `<tr>
            <td><strong>${teacherEscape(teacher.name)}</strong><br><span class="muted-cell">${teacherEscape(teacher.email)}</span></td>
            <td>${teacherEscape(teacher.employee_id)}</td><td>${teacherEscape(teacher.department)}</td>
            <td>${teacher.active_courses}</td><td>${teacher.students}</td><td>${Number(teacher.rating).toFixed(1)} / 5</td>
            <td><div class="table-actions"><button class="button button-small" data-edit-teacher="${teacher.id}">Edit</button>
            <button class="button button-small button-danger" data-delete-teacher="${teacher.id}">Delete</button></div></td>
        </tr>`).join("")}</tbody></table></div>`;
}

async function openTeacherEditor(teacherId = null) {
    const detail = teacherId ? await window.eduFlowDashboard.api(`/api/admin/teachers/${teacherId}`) : { teacher: {} };
    const teacher = detail.teacher;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${teacherId ? "Edit" : "Add"} teacher">
        <div class="modal-head"><h2>${teacherId ? "Edit teacher" : "Add teacher"}</h2><button class="icon-button" type="button" aria-label="Close">×</button></div>
        <form class="form-grid">
            ${teacherField("Full name", "name", "text", true, teacher.name)}
            ${teacherField("Employee ID", "employeeId", "text", true, teacher.employee_id)}
            ${teacherField("Email", "email", "email", true, teacher.email)}
            ${teacherField("Phone", "phone", "tel", false, teacher.phone)}
            ${teacherField("Department", "department", "text", true, teacher.department)}
            ${teacherField("Title", "title", "text", false, teacher.title)}
            ${teacherField("Rating (0–5)", "rating", "number", false, teacher.rating ?? 0)}
            <div class="field field-full form-actions"><button type="button" class="button" data-close>Cancel</button>
                <button type="submit" class="button button-primary">Save teacher</button></div>
            <div class="field field-full" id="teacher-modal-error" role="status"></div>
        </form></section>`;
    document.body.append(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector(".icon-button").addEventListener("click", close);
    backdrop.querySelector("[data-close]").addEventListener("click", close);
    backdrop.addEventListener("click", event => {
        if (event.target === backdrop) close();
    });
    backdrop.querySelector("form").addEventListener("submit", async event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget).entries());
        data.rating = Number(data.rating);
        try {
            await window.eduFlowDashboard.api(
                teacherId ? `/api/admin/teachers/${teacherId}` : "/api/admin/teachers",
                { method: teacherId ? "PUT" : "POST", body: JSON.stringify(data) }
            );
            close();
            await loadAdminTeachers(document.getElementById("teacher-search").value);
            showTeacherNotice("Teacher record saved.");
        } catch (error) {
            backdrop.querySelector("#teacher-modal-error").innerHTML = `<div class="notice notice-error">${teacherEscape(error.message)}</div>`;
        }
    });
}

async function renderAdminTeacherManager() {
    teacherContent.innerHTML = `
        <div class="page-heading"><div><div class="eyebrow">Admin management</div><h1>Teachers</h1>
        <p>Manage teacher profiles, employee IDs, and assigned teaching load.</p></div>
        <button class="button button-primary" id="add-teacher">＋ Add teacher</button></div>
        <div id="teacher-notice" class="notice" role="status"></div>
        <section class="panel"><div class="panel-heading"><div><h2>Teacher directory</h2><p>Teacher profiles are linked to login accounts by email address.</p></div>
            <label class="table-search"><span>⌕</span><input id="teacher-search" type="search" placeholder="Search teachers..."></label></div>
            <div id="teacher-table" class="empty-state">Loading teachers…</div></section>`;
    await loadAdminTeachers();
    document.getElementById("add-teacher").addEventListener("click", () => openTeacherEditor().catch(error => showTeacherNotice(error.message, true)));
    let timer;
    document.getElementById("teacher-search").addEventListener("input", event => {
        clearTimeout(timer);
        timer = setTimeout(() => loadAdminTeachers(event.target.value).catch(error => showTeacherNotice(error.message, true)), 180);
    });
    teacherContent.addEventListener("click", async event => {
        const edit = event.target.closest("[data-edit-teacher]");
        const remove = event.target.closest("[data-delete-teacher]");
        if (edit) openTeacherEditor(Number(edit.dataset.editTeacher)).catch(error => showTeacherNotice(error.message, true));
        if (remove && window.confirm("Delete this teacher and all assigned classes?")) {
            try {
                await window.eduFlowDashboard.api(`/api/admin/teachers/${remove.dataset.deleteTeacher}`, { method: "DELETE" });
                await loadAdminTeachers(document.getElementById("teacher-search").value);
                showTeacherNotice("Teacher record deleted.");
            } catch (error) {
                showTeacherNotice(error.message, true);
            }
        }
    });
}

async function renderTeacherProfile(data) {
    const teacher = data.teacher;
    teacherContent.innerHTML = `
        <div class="profile-banner panel">
            <span class="profile-avatar">${teacherEscape(teacher.name.slice(0, 2).toUpperCase())}</span>
            <div class="profile-meta"><h2>${teacherEscape(teacher.name)} <span class="status-pill">Active</span></h2>
                <p>${teacherEscape(teacher.department)} · ${teacherEscape(teacher.employee_id)} · ${teacherEscape(teacher.email)}</p></div>
            <a class="button button-primary" href="teacher-attendance.html">Mark student attendance</a>
        </div>
        <section class="profile-stats">
            <article class="profile-stat"><span>Assigned classes</span><strong>${data.classes.length}</strong></article>
            <article class="profile-stat"><span>Students</span><strong>${data.studentCount}</strong></article>
            <article class="profile-stat"><span>Attendance recorded</span><strong>${data.attendanceRate}%</strong></article>
            <article class="profile-stat"><span>Rating</span><strong>${Number(teacher.rating).toFixed(1)} / 5</strong></article>
        </section>
        <div class="profile-tabs"><a class="active" href="#overview">Overview</a><a href="#courses">Courses</a><a href="teacher-attendance.html">Attendance</a></div>
        <section class="profile-columns" id="overview">
            <article class="panel"><div class="panel-heading"><div><h2>Teaching overview</h2><p>Classes and course assignments</p></div></div>
                ${data.classes.length ? `<div class="teaching-list">${data.classes.map(item => `<div class="teaching-item">
                    <span class="course-symbol">▤</span><div><strong>${teacherEscape(item.course_name)}</strong><small>${teacherEscape(item.course_code)} · ${teacherEscape(item.name)}</small></div>
                    <span class="class-count">${item.student_count} students</span></div>`).join("")}</div>` : `<div class="empty-state">No classes have been assigned yet.</div>`}
            </article>
            <article class="panel"><div class="panel-heading"><div><h2>Personal information</h2><p>Teacher profile</p></div></div>
                <div class="detail-list">
                    <div class="detail-item"><span>Employee ID</span><strong>${teacherEscape(teacher.employee_id)}</strong></div>
                    <div class="detail-item"><span>Title</span><strong>${teacherEscape(teacher.title || "—")}</strong></div>
                    <div class="detail-item"><span>Email</span><strong>${teacherEscape(teacher.email)}</strong></div>
                    <div class="detail-item"><span>Phone</span><strong>${teacherEscape(teacher.phone || "—")}</strong></div>
                    <div class="detail-item field-full"><span>Department</span><strong>${teacherEscape(teacher.department)}</strong></div>
                </div>
            </article>
        </section>
        <section class="panel profile-section" id="courses"><div class="panel-heading"><div><h2>Assigned courses and classes</h2><p>Attendance is only available for your assigned classes.</p></div></div>
            ${data.classes.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Course</th><th>Class</th><th>Schedule</th><th>Room</th><th>Students</th></tr></thead><tbody>
                ${data.classes.map(item => `<tr><td>${teacherEscape(item.course_code)} · ${teacherEscape(item.course_name)}</td><td>${teacherEscape(item.name)}</td><td>${teacherEscape(item.schedule || "—")}</td><td>${teacherEscape(item.room || "—")}</td><td>${item.student_count}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No course assignments yet.</div>`}
        </section>`;
}

async function renderTeacherGate() {
    teacherContent.innerHTML = `
        <div class="page-heading"><div><div class="eyebrow">Teacher portal</div><h1>Verify your teacher profile</h1>
        <p>Enter your employee ID to open your profile and assigned classes.</p></div></div>
        <section class="panel identity-panel"><form id="teacher-identity-form" class="form-grid">
            ${teacherField("Teacher / employee ID", "employeeId", "text", true)}
            <div class="field field-full"><button class="button button-primary" type="submit">View my profile</button></div>
            <div class="field field-full" id="identity-error" role="status"></div>
        </form></section>`;
    document.getElementById("teacher-identity-form").addEventListener("submit", async event => {
        event.preventDefault();
        const employeeId = new FormData(event.currentTarget).get("employeeId");
        const errorTarget = document.getElementById("identity-error");
        try {
            renderTeacherProfile(await window.eduFlowDashboard.api(`/api/teacher/profile?employeeId=${encodeURIComponent(employeeId)}`));
        } catch (error) {
            errorTarget.innerHTML = `<div class="notice notice-error">${teacherEscape(error.message)}</div>`;
        }
    });
}

document.addEventListener("eduflow:dashboard-ready", () => {
    if (window.eduFlowDashboard.user.role === "admin") {
        renderAdminTeacherManager().catch(error => {
            teacherContent.innerHTML = `<div class="notice notice-error">${teacherEscape(error.message)}</div>`;
        });
    } else {
        renderTeacherGate();
    }
});
