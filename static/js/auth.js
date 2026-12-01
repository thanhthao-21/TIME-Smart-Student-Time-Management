/**
 * Class Optima - Authentication (Login & Register)
 */

document.addEventListener("DOMContentLoaded", () => {
    const loginForm = $("#loginForm");
    const registerForm = $("#registerForm");
    const authMsg = $("#authMsg");
    const tabLogin = $("#tabLogin");
    const tabRegister = $("#tabRegister");
    const linkToRegister = $("#linkToRegister");
    const linkToLogin = $("#linkToLogin");
    const btnLoginSubmit = $("#btnLoginSubmit");
    const btnRegisterSubmit = $("#btnRegisterSubmit");

    function switchTab(tab) {
        showMsg(authMsg, "");
        if (tab === "login") {
            loginForm.style.display = "block";
            registerForm.style.display = "none";
            tabLogin.classList.add("active");
            tabRegister.classList.remove("active");
        } else {
            loginForm.style.display = "none";
            registerForm.style.display = "block";
            tabLogin.classList.remove("active");
            tabRegister.classList.add("active");
        }
    }

    if (tabLogin) tabLogin.addEventListener("click", () => switchTab("login"));
    if (tabRegister) tabRegister.addEventListener("click", () => switchTab("register"));
    if (linkToRegister) linkToRegister.addEventListener("click", () => switchTab("register"));
    if (linkToLogin) linkToLogin.addEventListener("click", () => switchTab("login"));

    // Đăng nhập
    if (loginForm) {
        loginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = loginForm.elements.email.value.trim();
            const password = loginForm.elements.password.value;

            if (!email || !password) {
                return showMsg(authMsg, "Vui lòng nhập đầy đủ địa chỉ email và mật khẩu.", "er");
            }

            btnLoginSubmit.disabled = true;
            btnLoginSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang đăng nhập...';
            showMsg(authMsg, "");

            try {
                await API.post(URL_API.login, { email, password });
                showMsg(authMsg, "Đăng nhập thành công! Đang chuyển hướng...", "ok");
                toast("Đăng nhập thành công!", "ok");
                setTimeout(() => {
                    location.href = "/dashboard";
                }, 700);
            } catch (err) {
                showMsg(authMsg, err.message || "Email hoặc mật khẩu không chính xác.", "er");
            } finally {
                btnLoginSubmit.disabled = false;
                btnLoginSubmit.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Đăng nhập';
            }
        });
    }

    // Đăng ký
    if (registerForm) {
        registerForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const f = registerForm.elements;
            const full_name = f.full_name.value.trim();
            const email = f.email.value.trim();
            const password = f.password.value;
            const confirm_password = f.confirm_password.value;

            if (!full_name || !email || !password || !confirm_password) {
                return showMsg(authMsg, "Vui lòng điền đầy đủ tất cả các trường.", "er");
            }

            if (password.length < 6) {
                return showMsg(authMsg, "Mật khẩu phải có độ dài tối thiểu 6 ký tự.", "er");
            }

            if (password !== confirm_password) {
                return showMsg(authMsg, "Mật khẩu xác nhận không khớp.", "er");
            }

            btnRegisterSubmit.disabled = true;
            btnRegisterSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang tạo tài khoản...';
            showMsg(authMsg, "");

            try {
                await API.post(URL_API.register, { full_name, email, password });
                registerForm.reset();
                switchTab("login");
                showMsg(authMsg, "Đăng ký tài khoản thành công! Bạn có thể đăng nhập ngay bây giờ.", "ok");
                toast("Đăng ký thành công!", "ok");
            } catch (err) {
                showMsg(authMsg, err.message || "Không thể tạo tài khoản. Vui lòng thử lại.", "er");
            } finally {
                btnRegisterSubmit.disabled = false;
                btnRegisterSubmit.innerHTML = '<i class="fa-solid fa-user-plus"></i> Đăng ký tài khoản';
            }
        });
    }
});
