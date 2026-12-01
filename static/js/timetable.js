/**
 * Class Optima - Timetable & CSV Import Controller
 */

let timetableRows = [];

document.addEventListener("DOMContentLoaded", () => {
  initCsvUploader();
  initSampleDownload();
  initFilterControls();
  initClassModal();
  initCsvPanelToggle();
  initExportButtons();

  loadTimetable();
});

function initCsvPanelToggle() {
  const csvPanel = $("#csvImportPanel");
  const toggleBtn = $("#btnToggleCsvPanel");
  const closeBtn = $("#btnCloseCsvPanel");
  if (!csvPanel) return;
  if (toggleBtn) toggleBtn.addEventListener("click", () => {
    csvPanel.style.display = csvPanel.style.display === "none" ? "block" : "none";
  });
  if (closeBtn) closeBtn.addEventListener("click", () => {
    csvPanel.style.display = "none";
  });
}

function initExportButtons() {
  const picker = $("#exportWeekPicker");
  if (picker && !picker.value) {
    picker.value = toYMD(new Date());
  }
  const btnExcel = $("#btnExportExcel");
  if (btnExcel) btnExcel.addEventListener("click", () => {
    const weekVal = picker ? picker.value : "";
    const url = URL_API.timetableExportExcel + (weekVal ? "?week_start=" + weekVal : "");
    window.location.href = url;
  });
}

function initCsvUploader() {
  const dropZone = $("#csvDropZone");
  const fileInput = $("#csvFileInput");
  const nameDisplay = $("#csvFileNameDisplay");
  const statusAlert = $("#csvStatusAlert");
  const errorsContainer = $("#csvErrorsContainer");
  const errorsList = $("#csvErrorsList");

  if (!dropZone || !fileInput) return;

  dropZone.addEventListener("click", () => fileInput.click());

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      fileInput.files = e.dataTransfer.files;
      handleFileSelected();
    }
  });

  fileInput.addEventListener("change", handleFileSelected);

  function handleFileSelected() {
    const file = fileInput.files[0];
    if (file) {
      nameDisplay.style.display = "inline-block";
      nameDisplay.innerHTML = `<i class="fa-solid fa-file-csv"></i> ${esc(file.name)} (${(file.size / 1024).toFixed(1)} KB)`;
      showMsg(statusAlert, "");
      errorsContainer.style.display = "none";
    } else {
      nameDisplay.style.display = "none";
    }
  }

  // Validate CSV
  $("#btnValidateCsv").addEventListener("click", () => runCsvAction(URL_API.timetableValidate, false));

  // Import CSV
  $("#btnImportCsv").addEventListener("click", () => runCsvAction(URL_API.timetableImport, true));
}

async function runCsvAction(url, isImport) {
  const fileInput = $("#csvFileInput");
  const statusAlert = $("#csvStatusAlert");
  const errorsContainer = $("#csvErrorsContainer");
  const errorsList = $("#csvErrorsList");
  const file = fileInput.files[0];

  errorsContainer.style.display = "none";
  errorsList.innerHTML = "";

  if (!file) {
    return showMsg(statusAlert, "Vui lòng chọn hoặc kéo thả một file CSV trước.", "er");
  }

  const btn = isImport ? $("#btnImportCsv") : $("#btnValidateCsv");
  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xử lý...';
  showMsg(statusAlert, "");

  const fd = new FormData();
  fd.append("file", file);

  try {
    const res = await API.upload(url, fd);

    if (isImport) {
      showMsg(statusAlert, `Nhập thời khóa biểu thành công! Đã thêm ${res.imported_count} buổi học vào lịch trình.`, "ok");
      toast(`Đã nhập thành công ${res.imported_count} môn học!`, "ok");
      fileInput.value = "";
      $("#csvFileNameDisplay").style.display = "none";
      await loadTimetable();
    } else {
      if (res.valid) {
        showMsg(statusAlert, `File CSV hoàn toàn hợp lệ! Sẵn sàng nhập ${res.row_count} dòng dữ liệu vào hệ thống.`, "ok");
      } else {
        showMsg(statusAlert, `Phát hiện ${res.errors.length} lỗi trong file CSV. Vui lòng kiểm tra lại theo danh sách bên dưới:`, "er");
        showCsvErrors(res.errors);
      }
    }
  } catch (err) {
    showMsg(statusAlert, err.message || "Xử lý file thất bại.", "er");
    if (err.errors && err.errors.length) {
      showCsvErrors(err.errors);
      if (isImport && err.errors.every(x => x.type === "conflict")) {
        confirmConflict(
          err.errors.map(x => `Dòng ${x.line}: ${x.message}`).join(" | "),
          async () => {
            const fdForce = new FormData();
            fdForce.append("file", file);
            fdForce.append("force", "true");
            try {
              const resForce = await API.upload(url, fdForce);
              errorsContainer.style.display = "none";
              showMsg(statusAlert, `Nhập thời khóa biểu thành công! Đã thêm ${resForce.imported_count} buổi học vào lịch trình.`, "ok");
              toast(`Đã nhập thành công ${resForce.imported_count} môn học!`, "ok");
              fileInput.value = "";
              $("#csvFileNameDisplay").style.display = "none";
              await loadTimetable();
            } catch (err2) {
              showMsg(statusAlert, err2.message || "Không thể nhập CSV.", "er");
            }
          }
        );
      }
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

function showCsvErrors(errors) {
  const container = $("#csvErrorsContainer");
  const list = $("#csvErrorsList");
  if (!errors || !errors.length) return;

  list.innerHTML = errors.map(err => `
    <li>
      <strong>${err.line ? `Dòng ${err.line}: ` : ""}</strong>
      ${esc(err.message)}
    </li>
  `).join("");
  container.style.display = "block";
}

function initSampleDownload() {
  const btn = $("#btnDownloadSampleCsv");
  if (!btn) return;

  btn.addEventListener("click", () => {
    const sampleContent = 
`title,start_time,end_time,schedule_type,location,note
Toán rời rạc,2026-12-01 07:00,2026-12-01 09:00,class,Phòng A101,Lý thuyết chương 1
Cấu trúc dữ liệu & Giải thuật,2026-12-01 09:30,2026-12-01 11:30,class,Phòng B202,Thực hành trên máy
Lập trình Web nâng cao,2026-12-02 13:30,2026-12-02 16:30,class,Giảng đường H3,Học bài tập lớn
Kiến trúc máy tính,2026-12-03 07:30,2026-12-03 10:30,class,Phòng A305,Kiểm tra giữa kỳ
Mạng máy tính,2026-12-04 08:00,2026-12-04 11:00,class,Phòng Lab 2,Thực hành mô phỏng Cisco`;

    const blob = new Blob(["\uFEFF" + sampleContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "thoi_khoa_bieu_mau.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast("Đã tải xuống file CSV mẫu!", "ok");
  });
}

function initFilterControls() {
  $("#btnFilterTimetable").addEventListener("click", loadTimetable);
  $("#filterTimetableQ").addEventListener("keydown", (e) => {
    if (e.key === "Enter") loadTimetable();
  });
  $("#filterTimetableDate").addEventListener("change", loadTimetable);
  $("#btnResetFilterTimetable").addEventListener("click", () => {
    $("#filterTimetableQ").value = "";
    $("#filterTimetableDate").value = "";
    loadTimetable();
  });
}

async function loadTimetable() {
  const tbody = $("#timetableBody");
  const countBadge = $("#timetableCountBadge");
  const q = $("#filterTimetableQ").value.trim();
  const date = $("#filterTimetableDate").value;

  tbody.innerHTML = `
    <tr>
      <td colspan="6" style="text-align: center; padding: 28px; color: var(--text-light);">
        <i class="fa-solid fa-spinner fa-spin" style="margin-right: 8px;"></i> Đang tải dữ liệu thời khóa biểu...
      </td>
    </tr>
  `;

  try {
    timetableRows = await API.get(URL_API.timetable, { q, date }) || [];
    renderTimetable(timetableRows);
    countBadge.textContent = `Tổng cộng ${timetableRows.length} buổi học`;
  } catch (err) {
    toast(err.message || "Không thể tải thời khóa biểu.", "er");
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 28px; color: var(--danger-text);">
          <i class="fa-solid fa-triangle-exclamation"></i> ${esc(err.message)}
        </td>
      </tr>
    `;
  }
}

function renderTimetable(rows) {
  const tbody = $("#timetableBody");
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 36px 16px; color: var(--text-light);">
          <i class="fa-solid fa-calendar-xmark" style="font-size: 28px; color: #cbd5e1; margin-bottom: 8px; display: block;"></i>
          <span style="font-size: 13.5px; font-weight: 600; color: var(--text-secondary); display: block;">Không có môn học nào</span>
          <span style="font-size: 12px;">Hãy nhập file CSV hoặc bấm "Thêm môn học" ở góc trên.</span>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>
        <strong>${getDayOfWeekVN(r.date)}</strong><br>
        <small style="color:var(--text-muted)">${formatDateVN(r.date)}</small>
      </td>
      <td>
        <strong style="color:var(--primary); font-size:14px;">${esc(r.title)}</strong>
        ${r.note ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;"><i class="fa-regular fa-note-sticky"></i> ${esc(r.note)}</div>` : ""}
      </td>
      <td><span class="badge badge-class" style="font-size:12px;">${trimTime(r.start_time)}</span></td>
      <td><span class="badge badge-class" style="font-size:12px;">${trimTime(r.end_time)}</span></td>
      <td>
        ${r.location ? `<span><i class="fa-solid fa-location-dot" style="color:var(--text-muted)"></i> ${esc(r.location)}</span>` : '<span style="color:var(--text-light)">Chưa có</span>'}
      </td>
      <td style="text-align: right;">
        <button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="${r.id}" title="Sửa môn học">
          <i class="fa-regular fa-pen-to-square"></i>
        </button>
        <button type="button" class="btn btn-danger btn-sm" data-act="delete" data-id="${r.id}" title="Xóa môn học">
          <i class="fa-regular fa-trash-can"></i>
        </button>
      </td>
    </tr>
  `).join("");

  tbody.querySelectorAll("button[data-act]").forEach(btn => {
    btn.addEventListener("click", handleRowAction);
  });
}

function initClassModal() {
  $("#btnOpenAddClassModal").addEventListener("click", () => {
    const form = $("#classModalForm");
    form.reset();
    form.elements.id.value = "";
    $("#cm_date").value = new Date().toISOString().split("T")[0];
    $("#classModalTitle").innerHTML = '<i class="fa-solid fa-graduation-cap" style="color:var(--primary)"></i> Thêm môn học mới';
    showMsg($("#classModalMsg"), "");
    openModal("#classModal");
  });

  $("#btnClassModalClose").addEventListener("click", () => closeModal("#classModal"));
  $("#btnClassModalCancel").addEventListener("click", () => closeModal("#classModal"));

  $("#classModalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = form.elements;
    const msg = $("#classModalMsg");
    const saveBtn = $("#btnClassModalSave");

    const id = f.id.value;
    const body = {
      title: f.title.value.trim(),
      date: f.date.value,
      start_time: f.start_time.value,
      end_time: f.end_time.value,
      location: f.location.value.trim(),
      note: f.note.value.trim()
    };

    if (!body.title || !body.date || !body.start_time || !body.end_time) {
      return showMsg(msg, "Vui lòng nhập đầy đủ tên môn học, ngày và giờ.", "er");
    }

    if (toMinutes(body.end_time) <= toMinutes(body.start_time)) {
      return showMsg(msg, "Giờ kết thúc phải diễn ra sau giờ bắt đầu.", "er");
    }

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
    showMsg(msg, "");

    const submitClass = async (force = false) => {
      const payload = force ? { ...body, force: true } : body;
      if (id) {
        await API.put(`${URL_API.timetable}/${id}`, payload);
        toast("Đã cập nhật môn học thành công!", "ok");
      } else {
        await API.post(URL_API.timetable, payload);
        toast("Đã thêm môn học mới thành công!", "ok");
      }
      closeModal("#classModal");
      await loadTimetable();
    };

    try {
      const conflictMsg = await checkScheduleConflictFrontend(body.date, body.start_time, body.end_time, id || null);
      if (conflictMsg) {
        showMsg(msg, conflictMsg, "er");
        confirmConflict(conflictMsg, async () => {
          try {
            await submitClass(true);
          } catch (err2) {
            const errText2 = err2.message || "Không thể lưu môn học.";
            showMsg(msg, errText2, "er");
            toast(errText2, "er");
          }
        });
        return;
      }
      await submitClass(false);
    } catch (err) {
      if (err.status === 409) {
        showMsg(msg, err.message, "er");
        confirmConflict(err.message, async () => {
          try {
            await submitClass(true);
          } catch (err2) {
            showMsg(msg, err2.message || "Không thể lưu môn học.", "er");
            toast(err2.message || "Không thể lưu môn học.", "er");
          }
        });
        return;
      }
      const errText = err.message || "Không thể lưu môn học.";
      showMsg(msg, errText, "er");
      toast(errText, "er");
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu môn học';
    }
  });
}

function handleRowAction(e) {
  const btn = e.currentTarget;
  const action = btn.dataset.act;
  const id = btn.dataset.id;
  const row = timetableRows.find(r => String(r.id) === String(id));
  if (!row) return;

  if (action === "edit") {
    const form = $("#classModalForm");
    form.reset();
    form.elements.id.value = row.id;
    form.elements.title.value = row.title;
    form.elements.date.value = row.date;
    form.elements.start_time.value = trimTime(row.start_time);
    form.elements.end_time.value = trimTime(row.end_time);
    form.elements.location.value = row.location || "";
    form.elements.note.value = row.note || "";

    $("#classModalTitle").innerHTML = '<i class="fa-solid fa-pen-to-square" style="color:var(--primary)"></i> Cập nhật môn học';
    showMsg($("#classModalMsg"), "");
    openModal("#classModal");
  } else if (action === "delete") {
    confirmAction(
      `Bạn có chắc chắn muốn xóa môn "${row.title}" (${formatDateVN(row.date)}: ${trimTime(row.start_time)} - ${trimTime(row.end_time)}) khỏi thời khóa biểu?`,
      async () => {
        try {
          await API.del(`${URL_API.timetable}/${id}`);
          toast("Đã xóa môn học khỏi thời khóa biểu!", "ok");
          await loadTimetable();
        } catch (err) {
          toast(err.message || "Không thể xóa môn học.", "er");
        }
      },
      "Xóa môn học"
    );
  }
}
