const dashboardPage = document.body.dataset.page;
const pageTitles = {
    "admin-dashboard": "Dashboard",
    "student-profile": "Students",
    "teacher-profile": "Teachers",
    "teacher-attendance": "Attendance"
};
const pageLinks = {
    "admin-dashboard": { id: "admin-dashboard", href: "admin-dashboard.html", icon: "▦", label: "Dashboard" },
    "student-profile": { id: "student-profile", href: "student-profile.html", icon: "♙", label: "Students" },
    "teacher-profile": { id: "teacher-profile", href: "teacher-profile.html", icon: "♧", label: "Teachers" },
    courses: { id: "courses", href: "admin-dashboard.html#courses", icon: "▤", label: "Courses" },
    classes: { id: "classes", href: "admin-dashboard.html#classes", icon: "▣", label: "Classes" },
    "teacher-attendance": { id: "teacher-attendance", href: "teacher-attendance.html", icon: "▦", label: "Attendance" },
    fees: { id: "fees", href: "admin-dashboard.html#fees", icon: "▱", label: "Fees" }
};

async function dashboardRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });
    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.href = "login.html";
        throw new Error("Please sign in again.");
    }
    if (!response.ok) throw new Error(result.message || "The request could not be completed.");
    return result;
}

function createSidebar(user) {
    const sidebar = document.getElementById("sidebar");
    const links = user.role === "admin"
        ? Object.values(pageLinks)
        : user.role === "teacher"
            ? [pageLinks["teacher-profile"], pageLinks["teacher-attendance"]]
            : [pageLinks["student-profile"]];

    sidebar.innerHTML = `
        <a class="sidebar-brand" href="${user.role === "admin" ? "admin-dashboard.html" : user.role === "teacher" ? "teacher-profile.html" : "student-profile.html"}">
            <img src="../Images/header-logo.png" alt="">
            <span><strong>EduFlow</strong><small>Manage. Learn. Grow.</small></span>
        </a>
        <div class="sidebar-section-label">MAIN</div>
        <nav class="sidebar-nav" aria-label="Main navigation">
            ${links.map(link => `
                <a class="sidebar-link${dashboardPage === link.id ? " active" : ""}" href="${link.href}">
                    <span class="sidebar-icon" aria-hidden="true">${link.icon}</span>
                    <span>${link.label}</span>
                </a>
            `).join("")}
        </nav>
        <div class="sidebar-user">
            <span class="user-avatar">${escapeHtml(user.name.trim().slice(0, 1).toUpperCase())}</span>
            <span class="sidebar-user-copy"><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.role)}</small></span>
        </div>
    `;
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function createTopbar(user) {
    document.getElementById("topbar").innerHTML = `
        <div class="breadcrumb"><span>Home</span><span class="breadcrumb-divider">/</span><strong>${pageTitles[dashboardPage]}</strong></div>
        <div class="topbar-actions">
            <label class="global-search">
                <span aria-hidden="true">⌕</span>
                <input id="global-search" type="search" placeholder="Search students, courses..." aria-label="Search">
            </label>
            <button class="topbar-icon" type="button" aria-label="Notifications">♧<span class="notification-dot"></span></button>
            <span class="user-avatar topbar-avatar" aria-label="${escapeHtml(user.name)}">${escapeHtml(user.name.trim().slice(0, 1).toUpperCase())}</span>
        </div>
    `;
}

async function initializeDashboard() {
    try {
        const user = await dashboardRequest("/api/me");
        const allowed = {
            "admin-dashboard": ["admin"],
            "student-profile": ["admin", "student"],
            "teacher-profile": ["admin", "teacher"],
            "teacher-attendance": ["admin", "teacher"]
        };
        if (!allowed[dashboardPage] || !allowed[dashboardPage].includes(user.role)) {
            const home = user.role === "admin" ? "admin-dashboard.html"
                : user.role === "teacher" ? "teacher-profile.html" : "student-profile.html";
            window.location.href = home;
            return;
        }

        createSidebar(user);
        createTopbar(user);
        window.eduFlowDashboard = { user, page: dashboardPage, api: dashboardRequest };
        document.dispatchEvent(new CustomEvent("eduflow:dashboard-ready"));
    } catch (error) {
        if (error.message !== "Please sign in again.") {
            document.getElementById("page-content").innerHTML = `<div class="notice notice-error">${escapeHtml(error.message)}</div>`;
        }
    }
}

initializeDashboard();
