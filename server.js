const crypto = require("crypto");
const express = require("express");
const nodemailer = require("nodemailer");
const path = require("path");
require("dotenv").config();
const db = require("./database");
const { registerDashboardRoutes } = require("./dashboard-api");

const app = express();
const port = process.env.PORT || 3000;
const sessions = new Map();
const sessionLifetime = 24 * 60 * 60 * 1000;

app.use(express.json({ limit: "100kb" }));

function normalizeEmail(email) {
    return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
    return {
        salt,
        hash: crypto.scryptSync(password, salt, 64).toString("hex")
    };
}

function getSessionToken(req) {
    const cookieHeader = req.headers.cookie || "";
    const cookie = cookieHeader.split(";").map(value => value.trim()).find(value => value.startsWith("eduflow_session="));
    return cookie ? cookie.slice("eduflow_session=".length) : "";
}

function getCurrentUser(req) {
    const token = getSessionToken(req);
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
    }

    const user = db.prepare(`
        SELECT id, name, email, phone, role
        FROM users
        WHERE email = ? AND verified = 1
    `).get(session.email);

    if (!user) {
        sessions.delete(token);
        return null;
    }

    req.session = session;
    return user;
}

function requireAuth(req, res, next) {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ message: "Please sign in to continue" });
    req.user = user;
    next();
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ message: "You do not have permission to access this resource" });
        }
        next();
    };
}

function sendVerificationEmail(email, code) {
    if (process.env.DEMO_MODE !== "false") {
        return Promise.resolve({ demo: true, code });
    }
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        return Promise.reject(new Error("Gmail SMTP credentials are not configured"));
    }

    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD
        }
    });

    return transporter.sendMail({
        from: `"EduFlow" <${process.env.GMAIL_USER}>`,
        to: email,
        subject: "EduFlow verification code",
        text: `Your EduFlow verification code is ${code}. It expires in 10 minutes.`,
        html: `<p>Your EduFlow verification code is:</p><h2>${code}</h2><p>It expires in 10 minutes.</p>`
    }).then(() => ({ demo: false }));
}

app.post("/api/signup", (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const email = normalizeEmail(req.body.email);
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const role = req.body.role;
    const password = req.body.password;
    const rollNumber = typeof req.body.rollNumber === "string" ? req.body.rollNumber.trim() : "";
    const employeeId = typeof req.body.employeeId === "string" ? req.body.employeeId.trim() : "";

    if (
        !name ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !phone ||
        !["admin", "teacher", "student"].includes(role) ||
        typeof password !== "string" ||
        password.length < 8 ||
        (role === "student" && !rollNumber) ||
        (role === "teacher" && !employeeId)
    ) {
        return res.status(400).json({ message: "Check your details. Passwords must be at least 8 characters." });
    }

    if (role === "admin" && email !== normalizeEmail(process.env.ADMIN_EMAIL)) {
        return res.status(403).json({ message: "Admin accounts must use the configured administrator email." });
    }

    if (db.prepare("SELECT id FROM users WHERE email = ? OR phone = ?").get(email, phone)) {
        return res.status(409).json({ message: "Email or phone number already exists" });
    }

    const credentials = hashPassword(password);
    try {
        const createAccount = db.transaction(() => {
            if (role === "student") {
                const student = db.prepare("SELECT id, email FROM students WHERE roll_number = ?").get(rollNumber);
                if (!student) return { status: 409, message: "No student record matches that roll number. Ask the administrator to add you first." };
                const linkedAccount = student.email && db.prepare(
                    "SELECT 1 FROM users WHERE email = ? AND role = 'student'"
                ).get(student.email);
                if (linkedAccount) return { status: 409, message: "That student record is already linked to an account." };
                db.prepare("UPDATE students SET email = ?, phone = ? WHERE id = ?").run(email, phone, student.id);
            } else if (role === "teacher") {
                const teacher = db.prepare("SELECT id, email FROM teachers WHERE employee_id = ?").get(employeeId);
                if (!teacher) return { status: 409, message: "No teacher record matches that employee ID. Ask the administrator to add you first." };
                const linkedAccount = teacher.email && db.prepare(
                    "SELECT 1 FROM users WHERE email = ? AND role = 'teacher'"
                ).get(teacher.email);
                if (linkedAccount) return { status: 409, message: "That teacher record is already linked to an account." };
                db.prepare("UPDATE teachers SET email = ?, phone = ? WHERE id = ?").run(email, phone, teacher.id);
            }

            db.prepare(`
                INSERT INTO users (name, email, phone, role, password_hash, password_salt)
                VALUES (?, ?, ?, ?, ?, ?)
            `).run(name, email, phone, role, credentials.hash, credentials.salt);
            return null;
        });
        const error = createAccount();
        if (error) return res.status(error.status).json({ message: error.message });
    } catch (error) {
        if (error.code && error.code.startsWith("SQLITE_CONSTRAINT")) {
            return res.status(409).json({ message: "Email or phone number already exists, or this profile is already linked." });
        }
        console.error("Signup failed:", error);
        return res.status(500).json({ message: "Could not create the account." });
    }

    res.status(201).json({ email });
});

app.post("/api/send-code", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const user = db.prepare("SELECT verified FROM users WHERE email = ?").get(email);
    if (!user || user.verified) {
        return res.status(400).json({ message: "Please complete signup first" });
    }

    const now = Date.now();
    const existing = db.prepare("SELECT resend_at FROM verification_codes WHERE email = ?").get(email);
    if (existing && now < existing.resend_at) {
        const remainingSeconds = Math.ceil((existing.resend_at - now) / 1000);
        return res.status(429).json({
            message: `Please wait ${remainingSeconds} seconds before resending`,
            resendSeconds: remainingSeconds
        });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = now + 10 * 60 * 1000;
    const resendAt = now + 45 * 1000;

    try {
        const delivery = await sendVerificationEmail(email, code);
        db.prepare(`
            INSERT INTO verification_codes (email, code, expires_at, resend_at, attempts)
            VALUES (?, ?, ?, ?, 0)
            ON CONFLICT(email) DO UPDATE SET
                code = excluded.code,
                expires_at = excluded.expires_at,
                resend_at = excluded.resend_at,
                attempts = 0
        `).run(email, code, expiresAt, resendAt);

        const [localPart, domain] = email.split("@");
        const visible = Math.min(4, localPart.length);
        res.json({
            maskedEmail: `${"*".repeat(Math.max(0, localPart.length - visible))}${localPart.slice(-visible)}@${domain}`,
            resendSeconds: 45,
            demoMode: delivery.demo,
            demoCode: delivery.demo ? code : undefined
        });
    } catch (error) {
        console.error("Verification email delivery failed:", {
            code: error.code,
            responseCode: error.responseCode,
            command: error.command
        });
        if (error.code === "EAUTH" || error.responseCode === 535) {
            return res.status(502).json({ message: "Gmail rejected the credentials. Check the App Password in .env." });
        }
        res.status(502).json({ message: "Email could not be sent. Check the server logs for the SMTP error." });
    }
});

app.post("/api/verify-code", (req, res) => {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code || "");
    const verification = db.prepare("SELECT * FROM verification_codes WHERE email = ?").get(email);
    const user = db.prepare("SELECT id FROM users WHERE email = ? AND verified = 0").get(email);

    if (!verification || !user) {
        return res.status(400).json({ message: "Verification request not found" });
    }
    if (verification.expires_at <= Date.now()) {
        db.prepare("DELETE FROM verification_codes WHERE email = ?").run(email);
        return res.status(400).json({ message: "Verification code has expired" });
    }
    if (verification.attempts >= 5) {
        return res.status(429).json({ message: "Too many incorrect attempts. Resend the code to try again." });
    }
    if (code !== verification.code) {
        db.prepare("UPDATE verification_codes SET attempts = attempts + 1 WHERE email = ?").run(email);
        return res.status(400).json({ message: "Invalid verification code" });
    }

    db.prepare("UPDATE users SET verified = 1 WHERE email = ?").run(email);
    db.prepare("DELETE FROM verification_codes WHERE email = ?").run(email);
    res.json({ message: "Email verified successfully" });
});

app.post("/api/login", (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;
    const user = db.prepare(`
        SELECT id, name, email, phone, role, password_hash, password_salt
        FROM users
        WHERE email = ? AND verified = 1
    `).get(email);

    if (!user || typeof password !== "string") {
        return res.status(401).json({ message: "Invalid email and password" });
    }

    const submittedHash = crypto.scryptSync(password, user.password_salt, 64);
    const savedHash = Buffer.from(user.password_hash, "hex");
    if (savedHash.length !== submittedHash.length || !crypto.timingSafeEqual(savedHash, submittedHash)) {
        return res.status(401).json({ message: "Invalid email and password" });
    }

    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { email: user.email, expiresAt: Date.now() + sessionLifetime });
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `eduflow_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${secure}`);
    res.json({ name: user.name, email: user.email, role: user.role });
});

app.post("/api/logout", requireAuth, (req, res) => {
    sessions.delete(getSessionToken(req));
    res.setHeader("Set-Cookie", "eduflow_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
    res.json({ message: "Signed out" });
});

app.get("/api/me", requireAuth, (req, res) => {
    res.json({ id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role });
});

registerDashboardRoutes(app, { db, requireAuth, requireRole, logActivity: summary => {
    db.prepare("INSERT INTO activities (summary) VALUES (?)").run(summary);
} });

app.use(express.static(__dirname));

app.get("/", (req, res) => {
    res.redirect("/PAGES/login.html");
});

for (const page of ["admin-dashboard.html", "student-profile.html", "teacher-profile.html", "teacher-attendance.html"]) {
    app.get(`/${page}`, (req, res) => {
        res.redirect(`/PAGES/${page}`);
    });
}

app.listen(port, () => {
    console.log(`EduFlow running at http://localhost:${port}`);
});
