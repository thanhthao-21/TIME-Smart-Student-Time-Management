/**
 * Class Optima - Job Requirements Controller
 */

const DAYS_NAMES = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

document.addEventListener("DOMContentLoaded", async () => {
    initDayPills();
    initTimePreferenceCards();
    initQuickDayButtons();

    $("#reqForm").addEventListener("submit", handleSaveRequirements);

    await loadRequirements();
});

function initDayPills() {
    const container = $("#dayChecksContainer");
    if (!container) return;

    container.innerHTML = DAYS_NAMES.map(day => `
        <label class="check-pill" id="pill_${day.replace(/\s+/g, '')}">
            <input type="checkbox" name="available_days" value="${day}">
            <span>${day}</span>
        </label>
    `).join("");

    // Listen to changes to toggle .active class
    container.addEventListener("change", (e) => {
        if (e.target.matches("input[name='available_days']")) {
            e.target.closest(".check-pill").classList.toggle("active", e.target.checked);
        }
    });
}

function initTimePreferenceCards() {
    ["Morning", "Afternoon", "Evening"].forEach(timeType => {
        const card = $(`#card${timeType}`);
        if (!card) return;
        const input = card.querySelector("input[type='checkbox']");

        card.addEventListener("click", (e) => {
            // If click target isn't the input itself, toggle input
            if (e.target !== input) {
                input.checked = !input.checked;
            }
            card.classList.toggle("active", input.checked);
        });
    });
}

function initQuickDayButtons() {
    const setDays = (filterFn) => {
        $$("#dayChecksContainer input[name='available_days']").forEach(chk => {
            chk.checked = filterFn(chk.value);
            chk.closest(".check-pill").classList.toggle("active", chk.checked);
        });
    };

    $("#btnSelectAllDays").addEventListener("click", () => setDays(() => true));
    $("#btnClearDays").addEventListener("click", () => setDays(() => false));
    $("#btnSelectWeekdays").addEventListener("click", () => setDays((v) => ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6"].includes(v)));
    $("#btnSelectWeekend").addEventListener("click", () => setDays((v) => ["Thứ 7", "Chủ nhật"].includes(v)));
}

async function loadRequirements() {
    try {
        const data = await API.get(URL_API.jobRequirements);
        if (!data) return;

        const f = $("#reqForm").elements;
        if (data.weekly_hours) f.weekly_hours.value = data.weekly_hours;
        if (data.shifts_per_week) f.shifts_per_week.value = data.shifts_per_week;
        if (data.hours_per_shift) f.hours_per_shift.value = data.hours_per_shift;

        // Check available days
        if (Array.isArray(data.available_days)) {
            $$("#dayChecksContainer input[name='available_days']").forEach(chk => {
                chk.checked = data.available_days.includes(chk.value);
                chk.closest(".check-pill").classList.toggle("active", chk.checked);
            });
        }

        // Check preferred times
        if (Array.isArray(data.preferred_time)) {
            $$(".time-pref-card input[name='preferred_time']").forEach(chk => {
                chk.checked = data.preferred_time.includes(chk.value);
                chk.closest(".time-pref-card").classList.toggle("active", chk.checked);
            });
        }
    } catch (err) {
        console.error("Load requirements error:", err);
    }
}

async function handleSaveRequirements(e) {
    e.preventDefault();
    const f = $("#reqForm").elements;
    const msg = $("#reqMsg");
    const saveBtn = $("#btnSaveReq");

    const weekly_hours = Number(f.weekly_hours.value);
    const shifts_per_week = Number(f.shifts_per_week.value);
    const hours_per_shift = Number(f.hours_per_shift.value);

    const available_days = $$("#dayChecksContainer input[name='available_days']:checked").map(c => c.value);
    const preferred_time = $$(".time-pref-card input[name='preferred_time']:checked").map(c => c.value);

    if (!(weekly_hours > 0 && shifts_per_week > 0 && hours_per_shift > 0)) {
        return showMsg(msg, "Vui lòng nhập số giờ, số ca và thời lượng ca lớn hơn 0.", "er");
    }

    if (!available_days.length) {
        return showMsg(msg, "Vui lòng chọn ít nhất một ngày trong tuần bạn có thể làm.", "er");
    }

    if (!preferred_time.length) {
        return showMsg(msg, "Vui lòng chọn ít nhất một buổi ưu tiên (Sáng, Chiều hoặc Tối).", "er");
    }

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
    showMsg(msg, "");

    const body = {
        weekly_hours,
        shifts_per_week,
        hours_per_shift,
        available_days,
        preferred_time
    };

    try {
        await API.put(URL_API.jobRequirements, body);
        showMsg(msg, "Đã lưu yêu cầu làm thêm thành công! Bạn có thể chuyển sang tab 'Gợi ý ca làm' để hệ thống tìm ca phù hợp.", "ok");
        toast("Đã lưu yêu cầu làm thêm thành công!", "ok");
    } catch (err) {
        showMsg(msg, err.message || "Không thể lưu yêu cầu. Vui lòng thử lại.", "er");
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu yêu cầu làm thêm';
    }
}
