/**
 * Class Optima - Schedules Management Controller
 */

let scheduleList = [];

document.addEventListener("DOMContentLoaded", () => {
  fillOptions($("#m_category"), CATEGORIES);
  fillOptions($("#f_cat"), CATEGORIES, "Tất cả phân loại");

  const todayStr = toYMD(new Date());
  $("#m_date").value = todayStr;

  $("#searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    loadSchedules();
  });

  $("#btnResetSearch").addEventListener("click", () => {
    $("#searchForm").reset();
    loadSchedules();
  });

  $("#btnOpenAddModal").addEventListener("click", openAddModal);
  $("#btnModalClose").addEventListener("click", () => closeModal("#scheduleModal"));
  $("#btnModalCancel").addEventListener("click", () => closeModal("#scheduleModal"));
  $("#scheduleModalForm").addEventListener("submit", handleSaveSchedule);

  $("#schedulesContainer").addEventListener("click", handleScheduleAction);

  loadSchedules();
});

function openModal(selector) {
  const el = $(selector);
  if (el) el.classList.add("active");
}

function closeModal(selector) {
  const el = $(selector);
  if (el) el.classList.remove("active");
}

async function loadSchedules() {
  const params = Object.fromEntries(new FormData($("#searchForm")));
  const container = $("#schedulesContainer");
  const countText = $("#scheduleCountText");

  container.innerHTML = `
    <div class="empty-state">
      <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
      <div class="empty-state-title">Đang tải lịch trình...</div>
    </div>
  `;

  try {
    scheduleList = await API.get(URL_API.schedules, params) || [];
    renderSchedules(scheduleList);
    countText.textContent = `Tìm thấy ${scheduleList.length} lịch trình`;
  } catch (err) {
    toast(err.message || "Không thể tải danh sách lịch trình.", "er");
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="fa-solid fa-triangle-exclamation" style="color:var(--danger)"></i></div>
        <div class="empty-state-title">Lỗi kết nối máy chủ</div>
        <div class="empty-state-text">${esc(err.message)}</div>
        <button type="button" class="btn btn-outline btn-sm" onclick="loadSchedules()"><i class="fa-solid fa-rotate"></i> Thử lại</button>
      </div>
    `;
  }
}

function renderSchedules(list) {
  const container = $("#schedulesContainer");
  if (!container) return;

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state card">
        <div class="empty-state-icon"><i class="fa-regular fa-calendar-xmark"></i></div>
        <div class="empty-state-title">Không tìm thấy lịch trình nào</div>
        <div class="empty-state-text">Chưa có hoạt động nào phù hợp với bộ lọc hiện tại. Bạn có thể thêm mới ngay bây giờ.</div>
        <button type="button" class="btn btn-primary btn-sm" onclick="openAddModal()">
          <i class="fa-solid fa-plus"></i> Thêm lịch trình mới
        </button>
      </div>
    `;
    return;
  }

  const groups = {};
  list.forEach(item => {
    if (!groups[item.date]) groups[item.date] = [];
    groups[item.date].push(item);
  });

  const sortedDates = Object.keys(groups).sort();

  container.innerHTML = sortedDates.map(dateKey => {
    const items = groups[dateKey];
    const dayVN = getDayOfWeekVN(dateKey);
    const dateVN = formatDateVN(dateKey);

    const itemsHTML = items.map(s => `
      <div class="schedule-card-item cat-${esc(s.category)}">
        <div class="item-left-block">
          <div class="item-time-box">
            <span class="time-hours">${trimTime(s.start_time)} - ${trimTime(s.end_time)}</span>
            <span class="time-day">${formatDuration(toMinutes(s.end_time) - toMinutes(s.start_time))}</span>
          </div>

          <div class="item-details">
            <h4 class="item-name">${esc(s.title)}</h4>
            <div class="item-tags">
              <span class="badge badge-${s.category === 'extra_class' ? 'extra' : s.category}">
                <i class="${CATEGORY_ICONS[s.category] || 'fa-solid fa-calendar'}"></i> ${CATEGORIES[s.category] || s.category}
              </span>
              ${s.location ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(s.location)}</span>` : ""}
              ${s.note ? `<span><i class="fa-regular fa-note-sticky"></i> ${esc(s.note)}</span>` : ""}
            </div>
          </div>
        </div>

        <div class="item-actions">
          <button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="${s.id}" title="Sửa lịch trình">
            <i class="fa-regular fa-pen-to-square"></i> Sửa
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-act="delete" data-id="${s.id}" title="Xóa lịch trình">
            <i class="fa-regular fa-trash-can"></i> Xóa
          </button>
        </div>
      </div>
    `).join("");

    return `
      <div class="date-group-card">
        <div class="date-group-header">
          <div class="date-group-title">
            <i class="fa-regular fa-calendar-check" style="color:var(--primary)"></i>
            <span>${dayVN}, ${dateVN}</span>
          </div>
          <span class="date-group-badge">${items.length} hoạt động</span>
        </div>
        ${itemsHTML}
      </div>
    `;
  }).join("");
}

function openAddModal() {
  const form = $("#scheduleModalForm");
  form.reset();
  form.elements.id.value = "";
  $("#m_date").value = toYMD(new Date());
  $("#modalScheduleTitle").innerHTML = '<i class="fa-solid fa-calendar-plus" style="color:var(--primary)"></i> Thêm lịch trình mới';
  showMsg($("#modalFormMsg"), "");
  openModal("#scheduleModal");
}

function openEditModal(schedule) {
  const form = $("#scheduleModalForm");
  form.reset();
  form.elements.id.value = schedule.id;
  form.elements.title.value = schedule.title;
  form.elements.category.value = schedule.category;
  form.elements.date.value = schedule.date;
  form.elements.start_time.value = trimTime(schedule.start_time);
  form.elements.end_time.value = trimTime(schedule.end_time);
  form.elements.location.value = schedule.location || "";
  form.elements.note.value = schedule.note || "";

  $("#modalScheduleTitle").innerHTML = '<i class="fa-solid fa-pen-to-square" style="color:var(--primary)"></i> Cập nhật lịch trình';
  showMsg($("#modalFormMsg"), "");
  openModal("#scheduleModal");
}

async function handleSaveSchedule(e) {
  e.preventDefault();
  const form = e.target;
  const f = form.elements;
  const msg = $("#modalFormMsg");
  const saveBtn = $("#btnModalSave");

  const id = f.id.value;
  const body = {
    title: f.title.value.trim(),
    category: f.category.value,
    date: f.date.value,
    start_time: f.start_time.value,
    end_time: f.end_time.value,
    location: f.location.value.trim(),
    note: f.note.value.trim()
  };

  if (!body.title || !body.category || !body.date || !body.start_time || !body.end_time) {
    return showMsg(msg, "Vui lòng nhập đầy đủ tên, loại lịch, ngày và giờ.", "er");
  }

  if (toMinutes(body.end_time) <= toMinutes(body.start_time)) {
    return showMsg(msg, "Giờ kết thúc phải diễn ra sau giờ bắt đầu.", "er");
  }

  saveBtn.disabled = true;
  saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
  showMsg(msg, "");

  const submitSchedule = async (force = false) => {
    const payload = force ? { ...body, force: true } : body;
    if (id) {
      await API.put(`${URL_API.schedules}/${id}`, payload);
      toast("Đã cập nhật lịch trình thành công!", "ok");
    } else {
      await API.post(URL_API.schedules, payload);
      toast("Đã thêm lịch trình mới thành công!", "ok");
    }
    closeModal("#scheduleModal");
    await loadSchedules();
  };

  try {
    const conflictMsg = await checkScheduleConflictFrontend(body.date, body.start_time, body.end_time, id || null);
    if (conflictMsg) {
      showMsg(msg, conflictMsg, "er");
      confirmConflict(conflictMsg, async () => {
        try {
          await submitSchedule(true);
        } catch (err2) {
          const errText2 = err2.message || "Không thể lưu lịch trình.";
          showMsg(msg, errText2, "er");
          toast(errText2, "er");
        }
      });
      return;
    }
    await submitSchedule(false);
  } catch (err) {
    if (err.status === 409) {
      showMsg(msg, err.message, "er");
      confirmConflict(err.message, async () => {
        try {
          await submitSchedule(true);
        } catch (err2) {
          showMsg(msg, err2.message || "Không thể lưu lịch trình.", "er");
          toast(err2.message || "Không thể lưu lịch trình.", "er");
        }
      });
      return;
    }
    const errText = err.message || "Không thể lưu lịch trình. Vui lòng thử lại.";
    showMsg(msg, errText, "er");
    toast(errText, "er");
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu lịch trình';
  }
}

async function handleScheduleAction(e) {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;

  const action = btn.dataset.act;
  const id = btn.dataset.id;
  const schedule = scheduleList.find(s => String(s.id) === String(id));
  if (!schedule) return;

  if (action === "edit") {
    openEditModal(schedule);
  } else if (action === "delete") {
    confirmAction(
      `Bạn có chắc chắn muốn xóa lịch trình "${schedule.title}" (${formatDateVN(schedule.date)}: ${trimTime(schedule.start_time)} - ${trimTime(schedule.end_time)})?`,
      async () => {
        try {
          await API.del(`${URL_API.schedules}/${id}`);
          toast("Đã xóa lịch trình thành công!", "ok");
          await loadSchedules();
        } catch (err) {
          toast(err.message || "Không thể xóa lịch trình.", "er");
        }
      },
      "Xóa lịch trình"
    );
  }
}
