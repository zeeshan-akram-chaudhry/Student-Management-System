const attendanceContent = document.getElementById("page-content");
let attendanceClasses = [];
let currentRoster = [];

function attendanceEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function attendanceNotice(message, error = false) {
    const node = document.getElementById("attendance-notice");
    if (!node) return;
    node.textContent = message;
    node.className = `notice ${error ? "notice-error" : "notice-success"}`;
}

function todayDate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

async function loadRoster() {
    const classId = document.getElementById("attendance-class").value;
    const date = document.getElementById("attendance-date").value;
    if (!classId) {
        document.getElementById("attendance-roster").innerHTML = `<div class="empty-state">Choose an assigned class to see its student roster.</div>`;
        return;
    }

    try {
        const result = await window.eduFlowDashboard.api(`/api/attendance/classes/${classId}/roster?date=${encodeURIComponent(date)}`);
        currentRoster = result.students;
        if (!result.students.length) {
            document.getElementById("attendance-roster").innerHTML = `<div class="empty-state">No students are enrolled in this class yet.</div>`;
            return;
        }

        document.getElementById("attendance-roster").innerHTML = `
            <div class="table-wrap"><table class="data-table attendance-roster"><thead><tr>
                <th>Student</th><th>Roll number</th><th>Attendance status</th>
            </tr></thead><tbody>${result.students.map(student => `<tr>
                <td>${attendanceEscape(student.name)}</td><td>${attendanceEscape(student.roll_number)}</td>
                <td><select aria-label="Attendance status for ${attendanceEscape(student.name)}" data-student-id="${student.id}">
                    <option value="">Not marked</option>
                    <option value="present" ${student.status === "present" ? "selected" : ""}>Present</option>
                    <option value="absent" ${student.status === "absent" ? "selected" : ""}>Absent</option>
                    <option value="late" ${student.status === "late" ? "selected" : ""}>Late</option>
                    <option value="excused" ${student.status === "excused" ? "selected" : ""}>Excused</option>
                </select></td>
            </tr>`).join("")}</tbody></table></div>`;
    } catch (error) {
        document.getElementById("attendance-roster").innerHTML = `<div class="notice notice-error">${attendanceEscape(error.message)}</div>`;
    }
}

async function renderAttendance() {
    attendanceContent.innerHTML = `
        <div class="page-heading"><div><div class="eyebrow">${window.eduFlowDashboard.user.role === "admin" ? "Admin management" : "Teacher portal"}</div>
            <h1>Student attendance</h1><p>Record attendance for students in your assigned course and class.</p></div></div>
        <div id="attendance-notice" class="notice" role="status"></div>
        <section class="panel attendance-controls">
            <div class="field"><label for="attendance-class">Course and class</label><select id="attendance-class"><option value="">Choose an assigned class</option></select></div>
            <div class="field"><label for="attendance-date">Date</label><input id="attendance-date" type="date" value="${todayDate()}"></div>
            <div class="attendance-control-action"><button class="button" type="button" id="load-roster">Load roster</button></div>
        </section>
        <section class="panel"><div class="panel-heading attendance-roster-head"><div><h2>Class roster</h2><p>Choose a status for each enrolled student, then save.</p></div>
            <button class="button button-primary" type="button" id="save-attendance">Save attendance</button></div>
            <div id="attendance-roster" class="empty-state">Choose a class to load its roster.</div></section>`;

    try {
        const result = await window.eduFlowDashboard.api("/api/attendance/classes");
        attendanceClasses = result.classes;
        const select = document.getElementById("attendance-class");
        select.innerHTML += attendanceClasses.map(item => `<option value="${item.id}">${attendanceEscape(item.course_name)} · ${attendanceEscape(item.name)}${item.teacher_name ? ` — ${attendanceEscape(item.teacher_name)}` : ""}</option>`).join("");
        document.getElementById("load-roster").addEventListener("click", loadRoster);
        document.getElementById("attendance-class").addEventListener("change", loadRoster);
        document.getElementById("attendance-date").addEventListener("change", loadRoster);
        document.getElementById("save-attendance").addEventListener("click", saveAttendance);
        if (attendanceClasses.length === 0) {
            document.getElementById("attendance-roster").innerHTML = `<div class="empty-state">No classes are assigned yet. Ask an administrator to create a course, class, and enrollment.</div>`;
        }
    } catch (error) {
        document.getElementById("attendance-roster").innerHTML = `
            <div class="notice notice-error">${attendanceEscape(error.message)}</div>
            ${window.eduFlowDashboard.user.role === "teacher" ? `<a class="button" href="teacher-profile.html">Verify employee ID on profile</a>` : ""}`;
    }
}

async function saveAttendance() {
    const classId = Number(document.getElementById("attendance-class").value);
    const date = document.getElementById("attendance-date").value;
    const selects = Array.from(document.querySelectorAll("[data-student-id]"));
    if (!classId || !selects.length) {
        attendanceNotice("Load a class roster before saving attendance.", true);
        return;
    }
    const records = selects.filter(select => select.value).map(select => ({
        studentId: Number(select.dataset.studentId),
        status: select.value
    }));
    if (!records.length) {
        attendanceNotice("Choose a status for at least one student.", true);
        return;
    }

    try {
        const result = await window.eduFlowDashboard.api("/api/attendance/mark", {
            method: "POST",
            body: JSON.stringify({ classId, date, records })
        });
        attendanceNotice(`${result.count} attendance record${result.count === 1 ? "" : "s"} saved.`);
        await loadRoster();
    } catch (error) {
        attendanceNotice(error.message, true);
    }
}

document.addEventListener("eduflow:dashboard-ready", renderAttendance);
