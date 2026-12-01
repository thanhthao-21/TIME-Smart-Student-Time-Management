/**
 * Class Optima - Common Utilities & Shared UI Logic
 */

const CATEGORIES = {
  class: "Học chính khóa",
  extra_class: "Học thêm",
  work: "Làm thêm",
  personal: "Cá nhân"
};

const CATEGORY_ICONS = {
  class: "fa-solid fa-graduation-cap",
  extra_class: "fa-solid fa-book-open",
  work: "fa-solid fa-briefcase",
  personal: "fa-solid fa-user"
};

const DAYS_VI = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

const trimTime = t => t ? String(t).slice(0, 5) : "";

const toMinutes = t => {
  if (!t) return 0;
  const [h, m] = String(t).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

async function checkScheduleConflictFrontend(dateStr, startTime, endTime, excludeId = null) {
  if (!dateStr || !startTime || !endTime) return null;
  const newStart = toMinutes(startTime);
  const newEnd = toMinutes(endTime);
  if (newEnd <= newStart) return null;
  try {
    const existing = await API.get(URL_API.schedules, { date: dateStr }) || [];
    const hit = existing.find(item => {
      if (excludeId && String(item.id) === String(excludeId)) return false;
      const oldStart = toMinutes(item.start_time);
      const oldEnd = toMinutes(item.end_time);
      return oldStart < newEnd && oldEnd > newStart;
    });
    if (hit) {
      return `Trùng lịch với '${hit.title}' vào ngày ${formatDateVN(hit.date)} (${trimTime(hit.start_time)} - ${trimTime(hit.end_time)}). Không thể lưu lịch bị trùng.`;
    }
  } catch (e) {
    // Fallback để backend xử lý nếu kiểm tra trước thất bại
  }
  return null;
}

function formatDuration(minutes) {
  const m = Math.max(0, Math.floor(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h && r) return `${h} giờ ${r} phút`;
  if (h) return `${h} giờ`;
  return `${r} phút`;
}

function toYMD(dateObj) {
  const d = dateObj instanceof Date ? dateObj : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateVN(dateStr) {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getDayOfWeekVN(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay(); // 0 is Sunday
  return day === 0 ? "Chủ nhật" : `Thứ ${day + 1}`;
}

function formatFullDate(dateStr) {
  if (!dateStr) return "";
  return `${getDayOfWeekVN(dateStr)}, ${formatDateVN(dateStr)}`;
}

function showMsg(el, text, type) {
  if (!el) return;
  el.textContent = text || "";
  el.className = "alert" + (type === "ok" ? " alert-success" : type === "er" ? " alert-error" : type === "info" ? " alert-info" : "");
  el.style.display = text ? "flex" : "none";
}

let toastTimer;
function toast(text, type = "ok") {
  let t = $("#toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    document.body.appendChild(t);
  }
  t.className = `toast ${type === "er" ? "er" : "ok"} show`;
  t.innerHTML = `<i class="fa-solid ${type === "er" ? "fa-circle-xmark" : "fa-circle-check"}"></i> <span>${esc(text)}</span>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove("show");
  }, 3000);
}

function fillOptions(select, map, placeholder) {
  if (!select) return;
  let html = placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : "";
  html += Object.entries(map).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  select.innerHTML = html;
}

// Confirmation Dialog Helper
function confirmAction(message, onConfirm, title = "Xác nhận thao tác") {
  let modal = $("#globalConfirmModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "globalConfirmModal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card" style="max-width: 420px;">
        <div class="modal-header">
          <h3 class="modal-title" id="confirmModalTitle">Xác nhận</h3>
          <button type="button" class="btn-close-modal" id="confirmModalClose">&times;</button>
        </div>
        <div class="modal-body" id="confirmModalBody" style="font-size: 13.5px; color: var(--text-secondary); line-height: 1.5;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline btn-sm" id="confirmModalCancel">Hủy bỏ</button>
          <button type="button" class="btn btn-danger btn-sm" id="confirmModalOk">Đồng ý</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    $("#confirmModalClose").addEventListener("click", () => modal.classList.remove("active"));
    $("#confirmModalCancel").addEventListener("click", () => modal.classList.remove("active"));
  }

  $("#confirmModalTitle").textContent = title;
  $("#confirmModalBody").textContent = message;

  const okBtn = $("#confirmModalOk");
  const newOkBtn = okBtn.cloneNode(true);
  okBtn.parentNode.replaceChild(newOkBtn, okBtn);

  newOkBtn.addEventListener("click", async () => {
    modal.classList.remove("active");
    if (typeof onConfirm === "function") await onConfirm();
  });

  modal.classList.add("active");
}

function confirmConflict(message, onForceSave) {
  let modal = $("#conflictConfirmModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "conflictConfirmModal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card" style="max-width: 450px;">
        <div class="modal-header">
          <h3 class="modal-title" style="color: #b45309;">
            <i class="fa-solid fa-triangle-exclamation" style="color: #f59e0b;"></i> Cảnh báo trùng lịch
          </h3>
          <button type="button" class="btn-close-modal" id="conflictModalClose">&times;</button>
        </div>
        <div class="modal-body" id="conflictModalBody" style="font-size: 13.5px; color: var(--text-secondary); line-height: 1.55;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline btn-sm" id="conflictModalBack">Quay lại</button>
          <button type="button" class="btn btn-primary btn-sm" id="conflictModalForce" style="background: #d97706; border-color: #d97706;">Vẫn muốn lưu</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    $("#conflictModalClose").addEventListener("click", () => modal.classList.remove("active"));
    $("#conflictModalBack").addEventListener("click", () => modal.classList.remove("active"));
  }

  $("#conflictModalBody").textContent = message;

  const forceBtn = $("#conflictModalForce");
  const newForceBtn = forceBtn.cloneNode(true);
  forceBtn.parentNode.replaceChild(newForceBtn, forceBtn);

  newForceBtn.addEventListener("click", async () => {
    modal.classList.remove("active");
    if (typeof onForceSave === "function") await onForceSave();
  });

  modal.classList.add("active");
}

// Global Initialization
document.addEventListener("DOMContentLoaded", () => {
  // Mobile Sidebar Toggle
  const toggleBtn = $("#sidebarToggle");
  const sidebar = $("#appSidebar");
  const backdrop = $("#sidebarBackdrop");

  if (toggleBtn && sidebar) {
    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sidebar.classList.toggle("open");
      if (backdrop) backdrop.classList.toggle("active");
    });

    if (backdrop) {
      backdrop.addEventListener("click", () => {
        sidebar.classList.remove("open");
        backdrop.classList.remove("active");
      });
    }
  }

  // Header Date display
  const headerDate = $("#headerDateDisplay");
  if (headerDate) {
    const today = new Date();
    const options = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
    headerDate.textContent = today.toLocaleDateString("vi-VN", options);
  }

  // Logout handler
  const doLogout = async () => {
    try {
      await API.post(URL_API.logout);
    } catch (e) {}
    location.href = "/login";
  };
  const logoutBtn = $("#logoutBtn");
  if (logoutBtn) logoutBtn.addEventListener("click", doLogout);
  const headerLogoutBtn = $("#headerLogoutBtn");
  if (headerLogoutBtn) headerLogoutBtn.addEventListener("click", doLogout);

  // Fetch and update user display
  updateUserDisplay();
});

async function updateUserDisplay() {
  try {
    const user = await API.get(URL_API.profile);
    if (user && user.full_name) {
      const names = $$(".js-user-name");
      names.forEach(n => n.textContent = user.full_name);

      const parts = user.full_name.trim().split(" ");
      const initials = parts.length > 1
        ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
        : user.full_name.slice(0, 2).toUpperCase();

      const avatars = $$(".js-user-avatar");
      avatars.forEach(a => a.textContent = initials);
    }
  } catch (e) {
    // Ignored if unauthenticated
  }
}
