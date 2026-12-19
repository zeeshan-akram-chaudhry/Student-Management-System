const express = require("express");
const nodemailer = require("nodemailer");
const path = require("path");
const { randomBytes, randomInt, scryptSync, timingSafeEqual } = require("crypto");
require("dotenv").config();

const app = express();
app.use(express.json());

const port = process.env.PORT || 3000;
const verificationCodes = new Map();
const pendingUsers = new Map();
const users = new Map();

function createCode() {
    return String(randomInt(100000, 1000000));
}

function normalizeEmail(email) {
    return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
    return {
        salt,
        hash: scryptSync(password, salt, 64).toString("hex")
    };
}

function maskEmail(email) {
    const [localPart, domain] = email.split("@");
    if (!domain) return email;
    const visibleCharacters = Math.min(4, localPart.length);
    return `${"*".repeat(Math.max(0, localPart.length - visibleCharacters))}${localPart.slice(-visibleCharacters)}@${domain}`;
}

async function sendVerificationEmail(email, code) {
    if (process.env.DEMO_MODE !== "false") {
        return { demo: true, code };
    }

    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        throw new Error("Gmail SMTP credentials are not configured");
    }

    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD
        }
    });

    await transporter.sendMail({
        from: `"EduFlow" <${process.env.GMAIL_USER}>`,
        to: email,
        subject: "EduFlow verification code",
        text: `Your EduFlow verification code is ${code}. It expires in 10 minutes.`,
        html: `<p>Your EduFlow verification code is:</p><h2>${code}</h2><p>It expires in 10 minutes.</p>`
    });

    return { demo: false };
}

app.post("/api/signup", (req, res) => {
    const { name, phone, role, password } = req.body;
    const email = normalizeEmail(req.body.email);
    if (
        typeof name !== "string" || !name.trim() ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof phone !== "string" || !phone.trim() ||
        !["admin", "teacher", "student"].includes(role) ||
        typeof password !== "string" || !password
    ) {
        return res.status(400).json({ message: "Please fill all fields" });
    }
    if (
        users.has(email) ||
        pendingUsers.has(email) ||
        [...users.values(), ...pendingUsers.values()].some(user => user.phone === phone.trim())
    ) {
        return res.status(409).json({ message: "Email or phone number already exists" });
    }

    const passwordCredentials = hashPassword(password);
    pendingUsers.set(email, {
        name: name.trim(),
        email,
        phone: phone.trim(),
        role,
        passwordHash: passwordCredentials.hash,
        passwordSalt: passwordCredentials.salt
    });
    res.json({ email });
});

app.post("/api/send-code", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const pendingUser = pendingUsers.get(email);
    if (!pendingUser) {
        return res.status(400).json({ message: "Please complete signup first" });
    }

    const existingVerification = verificationCodes.get(email);
    if (existingVerification && Date.now() < existingVerification.resendAt) {
        const remainingSeconds = Math.ceil((existingVerification.resendAt - Date.now()) / 1000);
        return res.status(429).json({
            message: `Please wait ${remainingSeconds} seconds before resending`,
            resendSeconds: remainingSeconds
        });
    }

    const code = createCode();
    verificationCodes.set(email, {
        code,
        expiresAt: Date.now() + 10 * 60 * 1000,
        resendAt: Date.now() + 45 * 1000,
        attempts: 0
    });

    try {
        const delivery = await sendVerificationEmail(email, code);
        res.json({
            maskedEmail: maskEmail(email),
            resendSeconds: 45,
            demoMode: delivery.demo,
            demoCode: delivery.demo ? delivery.code : undefined
        });
    } catch (error) {
        verificationCodes.delete(email);
        console.error("Verification email delivery failed:", {
            code: error.code,
            responseCode: error.responseCode,
            command: error.command
        });

        if (error.code === "EAUTH" || error.responseCode === 535) {
            return res.status(502).json({
                message: "Gmail rejected the credentials. Use a valid Gmail App Password in .env."
            });
        }

        res.status(502).json({ message: "Email could not be sent. Check server logs for the SMTP error." });
    }
});

app.post("/api/verify-code", (req, res) => {
    const email = normalizeEmail(req.body.email);
    const { code } = req.body;
    const pendingUser = pendingUsers.get(email);
    const verification = verificationCodes.get(email);

    if (!pendingUser || !verification) {
        return res.status(400).json({ message: "Verification request not found" });
    }
    if (Date.now() > verification.expiresAt) {
        verificationCodes.delete(email);
        return res.status(400).json({ message: "Verification code has expired" });
    }
    if (verification.attempts >= 5) {
        return res.status(429).json({ message: "Too many incorrect attempts. Resend the code to try again." });
    }
    if (String(code) !== verification.code) {
        verification.attempts += 1;
        return res.status(400).json({ message: "Invalid verification code" });
    }

    users.set(email, pendingUser);
    pendingUsers.delete(email);
    verificationCodes.delete(email);
    res.json({ message: "Email verified successfully" });
});

app.post("/api/login", (req, res) => {
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;
    const user = users.get(email);
    if (!user || typeof password !== "string") {
        return res.status(401).json({ message: "Invalid Email and Password" });
    }

    const submittedHash = scryptSync(password, user.passwordSalt, 64);
    const savedHash = Buffer.from(user.passwordHash, "hex");
    if (savedHash.length !== submittedHash.length || !timingSafeEqual(savedHash, submittedHash)) {
        return res.status(401).json({ message: "Invalid Email and Password" });
    }
    res.json({
        name: user.name,
        email: user.email,
        role: user.role
    });
});

app.use(express.static(__dirname));

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "PAGES", "login.html"));
});

app.listen(port, () => {
    console.log(`EduFlow running at http://localhost:${port}`);
});
