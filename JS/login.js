let email = document.getElementById("email")
let password = document.getElementById("password")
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

        alertBox.classList.remove("error");
        alertBox.classList.add("success");
        alertBox.textContent = "Signed in successfully";
    } catch (error) {
        alertBox.classList.remove("success");
        alertBox.classList.add("error");
        alertBox.textContent = "Could not connect to the server";
    }
})