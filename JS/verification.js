const pendingEmail = localStorage.getItem("pendingEmail");
const emailElement = document.getElementById("verification-email");
const codeInputs = Array.from(document.querySelectorAll(".code-input"));
const resendButton = document.getElementById("resend-code");
const timerText = document.getElementById("timer-text");
const alertElement = document.getElementById("verification-alert");

let resendTimer;

function maskEmail(email) {
    const [localPart, domain] = email.split("@");
    if (!domain) return email;

    const visibleCharacters = Math.min(4, localPart.length);
    const hiddenLength = Math.max(0, localPart.length - visibleCharacters);
    return `${"*".repeat(hiddenLength)}${localPart.slice(-visibleCharacters)}@${domain}`;
}

async function startVerification() {
    if (!pendingEmail) {
        window.location.href = "../PAGES/signup.html";
        return;
    }

    try {
        resendButton.disabled = true;
        const response = await fetch("/api/send-code", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: pendingEmail })
        });
        const result = await response.json();
        if (!response.ok) {
            showAlert(result.message);
            if (response.status === 429 && Number.isInteger(result.resendSeconds)) {
                startTimer(Date.now() + result.resendSeconds * 1000);
            } else {
                resendButton.disabled = false;
            }
            return;
        }

        emailElement.textContent = result.maskedEmail;
        if (result.demoMode) {
            alertElement.textContent = `Demo verification code: ${result.demoCode}`;
            alertElement.classList.remove("error");
            alertElement.classList.add("demo-code");
        }
        startTimer(Date.now() + result.resendSeconds * 1000);
    } catch (error) {
        showAlert("Could not send the verification code");
        resendButton.disabled = false;
    }
}

function startTimer(resendAt) {
    clearInterval(resendTimer);

    resendTimer = setInterval(() => {
        const remainingMilliseconds = resendAt - Date.now();
        const remainingSeconds = Math.max(0, Math.ceil(remainingMilliseconds / 1000));

        if (remainingSeconds === 0) {
            clearInterval(resendTimer);
            timerText.textContent = "Didn't receive the code?";
            resendButton.disabled = false;
            return;
        }

        timerText.innerHTML = `Didn't receive the code? Resend in <strong id="timer-count">0:${String(remainingSeconds).padStart(2, "0")}</strong>`;
        resendButton.disabled = true;
    }, 250);
}

function getEnteredCode() {
    return codeInputs.map(input => input.value).join("");
}

function showAlert(message) {
    alertElement.textContent = message;
    alertElement.classList.remove("demo-code");
    alertElement.classList.add("error");
}

if (!pendingEmail) {
    window.location.href = "../PAGES/signup.html";
} else {
    emailElement.textContent = maskEmail(pendingEmail);
    startVerification();
}

codeInputs.forEach((input, index) => {
    input.addEventListener("input", () => {
        input.value = input.value.replace(/\D/g, "").slice(-1);
        alertElement.textContent = "";
        alertElement.classList.remove("error");
        codeInputs.forEach(codeInput => codeInput.classList.remove("active"));
        if (input.value && index < codeInputs.length - 1) {
            codeInputs[index + 1].focus();
            codeInputs[index + 1].classList.add("active");
        } else {
            input.classList.add("active");
        }
    });

    input.addEventListener("keydown", event => {
        if (event.key === "Backspace" && !input.value && index > 0) {
            codeInputs[index - 1].focus();
            codeInputs[index - 1].value = "";
        }
    });

    input.addEventListener("paste", event => {
        event.preventDefault();
        const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, codeInputs.length);
        digits.split("").forEach((digit, digitIndex) => {
            codeInputs[digitIndex].value = digit;
        });
        codeInputs[Math.min(digits.length, codeInputs.length - 1)].focus();
    });
});

document.querySelector(".code-form").addEventListener("submit", async event => {
    event.preventDefault();
    const enteredCode = getEnteredCode();

    if (enteredCode.length !== codeInputs.length) {
        showAlert("Please enter the complete verification code");
        return;
    }

    try {
        const response = await fetch("/api/verify-code", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: pendingEmail, code: enteredCode })
        });
        const result = await response.json();
        if (!response.ok) {
            showAlert(result.message);
            return;
        }

        localStorage.removeItem("pendingEmail");
        window.location.href = "../PAGES/login.html";
    } catch (error) {
        showAlert("Could not verify the code");
    }
});

resendButton.addEventListener("click", () => {
    startVerification();
    codeInputs.forEach(input => input.value = "");
    codeInputs[0].focus();
    alertElement.textContent = "";
    alertElement.classList.remove("error");
});