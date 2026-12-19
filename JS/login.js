let email = document.getElementById("email")
let password = document.getElementById("password")
const rolePages = {
    admin: "/PAGES/admin-dashboard.html",
    student: "/PAGES/student-profile.html",
    teacher: "/PAGES/teacher-profile.html"
};

document.querySelector(".login_form").addEventListener("submit", async function (e) {
    e.preventDefault();
    let alertBox = document.querySelector(".alert")
    if (email.value.trim() === "" || password.value === "") {
        alertBox.textContent = "Please fill all fields";
        alertBox.classList.remove("success");
        alertBox.classList.add("error")
        return
    }

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.value.trim(), password: password.value })
        });
        const result = await response.json();
        if (!response.ok) {
            alertBox.classList.remove("success");
            alertBox.classList.add("error");
            alertBox.textContent = result.message;
            return;
        }

        const destination = rolePages[result.role];
        if (!destination) {
            alertBox.textContent = "Account role is not recognized";
            alertBox.classList.remove("success");
            alertBox.classList.add("error");
            return;
        }

        window.location.href = destination;
    } catch (error) {
        alertBox.classList.remove("success");
        alertBox.classList.add("error");
        alertBox.textContent = "Could not connect to the server";
    }
})