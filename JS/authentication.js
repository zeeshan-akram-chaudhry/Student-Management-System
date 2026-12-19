function clearLegacyAuthData() {
    localStorage.removeItem("users");
    localStorage.removeItem("pendingUser");
    localStorage.removeItem("emailVerification");
}

clearLegacyAuthData();