/**
 * Class Optima - Profile & Password Controller
 */

document.addEventListener("DOMContentLoaded", async () => {
    await loadUserProfile();

    $("#profileForm").addEventListener("submit", handleUpdateProfile);
    $("#passwordForm").addEventListener("submit", handleChangePassword);
});

async function loadUserProfile() {
    try {
        const user = await API.get(URL_API.profile);
        if (!user) return;

        const f = $("#profileForm").elements;
        f.full_name.value = user.full_name || "";
        f.email.value = user.email || "";

        // Update name and email display across page
        const nameElements = $$(".js-user-name");
        nameElements.forEach(el => el.textContent = user.full_name);

        const emailElements = $$(".js-user-email");
        emailElements.forEach(el => el.textContent = user.email);

        const initials = user.full_name.split(" ").filter(Boolean).map(x => x[0]).slice(-2).join("").toUpperCase() || "SV";
        const avatarElements = $$(".js-user-avatar");
        avatarElements.forEach(el => el.textContent = initials);
    } catch (err) {
        console.error("Load profile error:", err);
    }
}

async function handleUpdateProfile(e) {
    e.preventDefault();
    const f = e.target.elements;
    const msg = $("#profileMsg");
    const saveBtn = $("#btnSaveProfile");

    const full_name = f.full_name.value.trim();
    const email = f.email.value.trim();

    if (!full_name || !email) {
        return showMsg(msg, "Vui lòng nhập đầy đủ họ tên và địa chỉ email.", "er");
    }

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
    showMsg(msg, "");

    try {
        const updated = await API.put(URL_API.profile, { full_name, email });
        showMsg(msg, "Đã cập nhật thông tin cá nhân thành công!", "ok");
        toast("Cập nhật thông tin thành công!", "ok");

        // Update UI
        $$(".js-user-name").forEach(el => el.textContent = updated.full_name);
        $$(".js-user-email").forEach(el => el.textContent = updated.email);
        const initials = updated.full_name.split(" ").filter(Boolean).map(x => x[0]).slice(-2).join("").toUpperCase() || "SV";
        $$(".js-user-avatar").forEach(el => el.textContent = initials);
    } catch (err) {
        showMsg(msg, err.message || "Không thể cập nhật thông tin cá nhân.", "er");
        toast(err.message || "Lỗi cập nhật hồ sơ.", "er");
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Cập nhật thông tin';
    }
}

async function handleChangePassword(e) {
    e.preventDefault();
    const f = e.target.elements;
    const msg = $("#passwordMsg");
    const saveBtn = $("#btnSavePassword");

    const current_password = f.current_password.value;
    const new_password = f.new_password.value;
    const confirm_password = f.confirm_password.value;

    if (!current_password || !new_password || !confirm_password) {
        return showMsg(msg, "Vui lòng nhập đầy đủ các trường mật khẩu.", "er");
    }

    if (new_password.length < 6) {
        return showMsg(msg, "Mật khẩu mới phải có tối thiểu 6 ký tự.", "er");
    }

    if (new_password !== confirm_password) {
        return showMsg(msg, "Xác nhận mật khẩu mới không trùng khớp.", "er");
    }

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang đổi mật khẩu...';
    showMsg(msg, "");

    try {
        await API.put(URL_API.password, { current_password, new_password });
        e.target.reset();
        showMsg(msg, "Đã đổi mật khẩu thành công!", "ok");
        toast("Đổi mật khẩu thành công!", "ok");
    } catch (err) {
        showMsg(msg, err.message || "Không thể đổi mật khẩu. Hãy kiểm tra mật khẩu hiện tại.", "er");
        toast(err.message || "Lỗi đổi mật khẩu.", "er");
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fa-solid fa-key"></i> Đổi mật khẩu';
    }
}
