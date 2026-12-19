let user_name = document.getElementById("name")
let user_email = document.getElementById("user_email")
let user_phone = document.getElementById("phone")
let role = document.getElementById("role")
let user_password = document.getElementById("user_password")
let confirm_password = document.getElementById("confirm_password")
document.querySelector(".signup_form").addEventListener("submit", async function (e) {
    e.preventDefault();
    let alertBox = document.querySelector(".alert")
    if (user_name.value.trim() === "" || user_email.value.trim() === "" || user_phone.value.trim() === "" || role.value.trim() === "" || user_password.value.trim() === "" || confirm_password.value.trim() === "") {
        alertBox.classList.add("error")
        return
    }
    if (user_password.value !== confirm_password.value) {
        alertBox.classList.add("error");
        alertBox.textContent = "Password does not match";
        return
    }
    const users_info = {
        name: user_name.value,
        email: user_email.value.trim(),
        phone: user_phone.value,
        role: role.value,
        password: user_password.value
    };

    try {
        const response = await fetch("/api/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(users_info)
        });
        const result = await response.json();
        if (!response.ok) {
            alertBox.classList.add("error");
            alertBox.textContent = result.message;
            return;
        }

        localStorage.setItem("pendingEmail", result.email);
        alertBox.classList.remove("error", "success");
        window.location.href = "verification.html";
    } catch (error) {
        alertBox.classList.add("error");
        alertBox.textContent = "Could not connect to the verification server";
    }
})