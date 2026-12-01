/**
 * Class Optima - Modern Dashboard Controller
 */

let currentWeekMonday = null;
let allWeekEvents = [];
let todayEventsCache = [];
let miniCalCurrentMonth = new Date();
let showFreeSlots = false;

document.addEventListener("DOMContentLoaded", () => {
  initWeekDates();
  loadDashboardData();
  initViewToggles();
  initWeekNavigation();
  initFreeSlotsToggle();
  initMiniCalendar();
  initFreeSlotModal();
});

function initWeekDates() {
  const today = new Date();
  const day = today.getDay();
  const diff = today.getDate() - day + (day === 0 ? -6 : 1);
  currentWeekMonday = new Date(today.setDate(diff));
  currentWeekMonday.setHours(0, 0, 0, 0);
}

async function loadDashboardData() {
  try {
    const data = await API.get(URL_API.dashboard);
    if (!data) return;

    // Stat Cards
    $("#statTotal").textContent = data.stat_total ?? 0;
    $("#statClass").textContent = data.stat_class ?? 0;
    $("#statPersonal").textContent = (data.stat_personal || 0) + (data.stat_work || 0);
    $("#statSuggestions").textContent = data.suggestion_count ?? 0;

    if (data.full_name) {
      const names = $$(".js-user-name");
      names.forEach(n => n.textContent = data.full_name);
    }

    // Cache today events & render right widgets
    todayEventsCache = data.today_schedules || [];
    renderTodaySummary(todayEventsCache);
    renderTodayFreeSlots(data.free_slots_today || [], data.free_minutes_today || 0);

    // Render Weekly Grid with initial week data
    allWeekEvents = data.week_schedules || [];
    renderWeeklyGrid();
    renderMiniCalendar();
  } catch (err) {
    console.error("Dashboard data load error:", err);
    toast(err.message || "Không thể tải dữ liệu bảng điều khiển.", "er");
  }
}

function setCalendarMode(mode) {
  const btnThisWeek = $("#btnTodayWeek");
  const btnToday = $("#btnViewToday");
  const gridContainer = $("#weeklyGridContainer");
  const todayContainer = $("#todayListContainer");
  const isToday = mode === "today";

  if (gridContainer) gridContainer.style.display = isToday ? "none" : "block";
  if (todayContainer) todayContainer.style.display = isToday ? "block" : "none";

  if (btnThisWeek) {
    btnThisWeek.classList.toggle("btn-primary", !isToday);
    btnThisWeek.classList.toggle("btn-outline", isToday);
  }
  if (btnToday) {
    btnToday.classList.toggle("btn-primary", isToday);
    btnToday.classList.toggle("btn-outline", !isToday);
  }
}

function initViewToggles() {
  const btnToday = $("#btnViewToday");
  const todayContainer = $("#todayListContainer");

  if (btnToday) {
    btnToday.addEventListener("click", () => {
      setCalendarMode("today");
      renderTodayFullList(todayEventsCache);
    });
  }

  const todaySummaryCard = $("#todaySummaryCard");
  if (todaySummaryCard && btnToday) {
    todaySummaryCard.addEventListener("click", () => {
      btnToday.click();
      todayContainer?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }
}

function updateFreeToggleButton() {
  const btn = $("#btnToggleFreeSlots");
  if (!btn) return;
  if (showFreeSlots) {
    btn.style.background = "#16a34a";
    btn.style.borderColor = "#16a34a";
    btn.style.color = "#ffffff";
    btn.innerHTML = '<i class="fa-solid fa-eye-slash"></i> Ẩn thời gian rảnh';
  } else {
    btn.style.background = "";
    btn.style.borderColor = "#16a34a";
    btn.style.color = "#15803d";
    btn.innerHTML = '<i class="fa-solid fa-leaf"></i> Gợi ý thời gian rảnh';
  }
}

function initFreeSlotsToggle() {
  const btn = $("#btnToggleFreeSlots");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    showFreeSlots = !showFreeSlots;
    updateFreeToggleButton();
    if (showFreeSlots) {
      setCalendarMode("week");
      await reloadWeekData();
    } else {
      renderWeeklyGrid();
      if ($("#todayListContainer")?.style.display !== "none") {
        renderTodayFullList(todayEventsCache);
      }
    }
  });
}

function initWeekNavigation() {
  $("#btnPrevWeek").addEventListener("click", async () => {
    setCalendarMode("week");
    showFreeSlots = false;
    updateFreeToggleButton();
    currentWeekMonday.setDate(currentWeekMonday.getDate() - 7);
    await reloadWeekData();
  });

  $("#btnNextWeek").addEventListener("click", async () => {
    setCalendarMode("week");
    showFreeSlots = false;
    updateFreeToggleButton();
    currentWeekMonday.setDate(currentWeekMonday.getDate() + 7);
    await reloadWeekData();
  });

  $("#btnTodayWeek").addEventListener("click", async () => {
    setCalendarMode("week");
    showFreeSlots = false;
    updateFreeToggleButton();
    initWeekDates();
    await reloadWeekData();
  });
}

async function reloadWeekData() {
  const fromDate = toISODate(currentWeekMonday);
  const sunday = new Date(currentWeekMonday);
  sunday.setDate(sunday.getDate() + 6);
  const toDate = toISODate(sunday);

  try {
    allWeekEvents = await API.get(URL_API.schedules, { from_date: fromDate, to_date: toDate }) || [];
    renderWeeklyGrid();
  } catch (err) {
    toast("Không thể tải lịch trình tuần này.", "er");
  }
}

function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCategoryClass(category) {
  if (category === "work") return "work";
  if (category === "personal") return "personal";
  if (category === "extra_class") return "extra";
  return "class";
}

function minutesToHHMM(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function computeFreeSlotsForDay(dayEvents, dateStr, startHour = 6, endHour = 22, minMinutes = 30) {
  const dayStart = startHour * 60;
  const dayEnd = endHour * 60;
  const busy = [];
  (dayEvents || []).forEach(ev => {
    const a = Math.max(dayStart, toMinutes(ev.start_time));
    const b = Math.min(dayEnd, toMinutes(ev.end_time));
    if (b > a) busy.push([a, b]);
  });
  busy.sort((x, y) => x[0] - y[0]);

  const merged = [];
  busy.forEach(([a, b]) => {
    if (!merged.length || a > merged[merged.length - 1][1]) {
      merged.push([a, b]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], b);
    }
  });

  const free = [];
  let cursor = dayStart;
  merged.forEach(([a, b]) => {
    if (a - cursor >= minMinutes) {
      free.push({
        date: dateStr,
        startMin: cursor,
        endMin: a,
        start_time: minutesToHHMM(cursor),
        end_time: minutesToHHMM(a),
        duration_minutes: a - cursor
      });
    }
    cursor = Math.max(cursor, b);
  });
  if (dayEnd - cursor >= minMinutes) {
    free.push({
      date: dateStr,
      startMin: cursor,
      endMin: dayEnd,
      start_time: minutesToHHMM(cursor),
      end_time: minutesToHHMM(dayEnd),
      duration_minutes: dayEnd - cursor
    });
  }
  return free;
}

function assignTimelineColumns(events) {
  const sorted = [...(events || [])].map(ev => ({
    ev,
    startMin: toMinutes(ev.start_time),
    endMin: Math.max(toMinutes(ev.start_time) + 15, toMinutes(ev.end_time))
  })).sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  // Chia thành các cụm giao nhau để chỉ tách cột khi thực sự chồng giờ
  const clusters = [];
  let curCluster = [];
  let clusterMaxEnd = -1;

  sorted.forEach(item => {
    if (!curCluster.length || item.startMin < clusterMaxEnd) {
      curCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      clusters.push(curCluster);
      curCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  });
  if (curCluster.length) clusters.push(curCluster);

  const positioned = [];
  clusters.forEach(cluster => {
    const trackEnds = [];
    cluster.forEach(item => {
      let col = trackEnds.findIndex(endT => endT <= item.startMin);
      if (col === -1) {
        col = trackEnds.length;
        trackEnds.push(item.endMin);
      } else {
        trackEnds[col] = item.endMin;
      }
      item.colIndex = col;
    });
    const colCount = Math.max(1, trackEnds.length);
    cluster.forEach(item => {
      item.colCount = colCount;
      positioned.push(item);
    });
  });
  return positioned;
}

function getFreeShortHint(slot) {
  const h = Math.floor(slot.startMin / 60);
  if (slot.duration_minutes >= 120) return h >= 18 ? "Tự do / Đọc sách" : "Tự học / Đi cà phê";
  if (slot.duration_minutes >= 60) return h >= 12 && h < 18 ? "Có thể đi cà phê" : "Tự học / Thư giãn";
  return "Nghỉ ngơi nhẹ";
}

function getFreeActivityList(slot) {
  const h = Math.floor(slot.startMin / 60);
  const d = slot.duration_minutes;
  const list = [];
  if (d >= 120) {
    list.push({ icon: "fa-book-open", text: "Tự học chuyên sâu, làm bài tập hoặc ôn tập kiến thức." });
    list.push({ icon: "fa-mug-hot", text: "Đi cà phê học nhóm hoặc đổi không gian làm việc." });
  } else if (d >= 60) {
    list.push({ icon: "fa-mug-hot", text: "Có thể đi cà phê thư giãn hoặc nghe podcast nhẹ nhàng." });
    list.push({ icon: "fa-pen-to-square", text: "Ôn nhanh bài cũ hoặc chuẩn bị tài liệu cho tiết sau." });
  } else {
    list.push({ icon: "fa-couch", text: "Nghỉ ngơi, chợp mắt ngắn để phục hồi năng lượng." });
    list.push({ icon: "fa-person-walking", text: "Vận động nhẹ, uống nước và thư giãn mắt." });
  }
  if (h >= 19) {
    list.push({ icon: "fa-moon", text: "Thời gian tự do buổi tối: đọc sách, thư giãn trước khi ngủ." });
  }
  return list;
}

function computeHourBounds(events, defaultStart = 6, defaultEnd = 22) {
  let minHour = defaultStart;
  let maxHour = defaultEnd;
  (events || []).forEach(ev => {
    const sh = Math.floor(toMinutes(ev.start_time) / 60);
    const eh = Math.ceil(toMinutes(ev.end_time) / 60);
    if (!Number.isNaN(sh) && sh < minHour) minHour = Math.max(0, sh);
    if (!Number.isNaN(eh) && eh > maxHour) maxHour = Math.min(24, eh);
  });
  return { minHour, maxHour };
}

function renderWeeklyGrid() {
  const grid = $("#weeklyGrid");
  if (!grid) return;
  grid.innerHTML = "";

  const todayStr = toISODate(new Date());
  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(currentWeekMonday);
    d.setDate(d.getDate() + i);
    weekDays.push({
      name: DAYS_VI[i],
      dateNumber: d.getDate(),
      dateStr: toISODate(d),
      isToday: toISODate(d) === todayStr
    });
  }

  $("#weekRangeDisplay").innerHTML = `<i class="fa-regular fa-calendar"></i> ${formatDateVN(weekDays[0].dateStr)} — ${formatDateVN(weekDays[6].dateStr)}`;

  const { minHour, maxHour } = computeHourBounds(allWeekEvents, 6, 22);
  const HOUR_HEIGHT = 46;
  const totalHeight = (maxHour - minHour) * HOUR_HEIGHT;

  // 1. Header Row
  const headerRow = document.createElement("div");
  headerRow.className = "weekly-timeline-header";

  const timeTh = document.createElement("div");
  timeTh.className = "grid-header-col";
  timeTh.innerHTML = '<i class="fa-regular fa-clock" style="font-size:15px;color:var(--primary)"></i>';
  headerRow.appendChild(timeTh);

  weekDays.forEach(wd => {
    const dayTh = document.createElement("div");
    dayTh.className = `grid-header-col ${wd.isToday ? "today" : ""}`;
    dayTh.innerHTML = `<span class="day-name">${wd.name}</span><span class="day-num">${wd.dateNumber}</span>`;
    headerRow.appendChild(dayTh);
  });
  grid.appendChild(headerRow);

  // 2. Timeline Body (Hours Col + 7 Day Columns)
  const bodyGrid = document.createElement("div");
  bodyGrid.className = "weekly-timeline-body";

  const hoursCol = document.createElement("div");
  hoursCol.className = "timeline-hours-col";
  for (let h = minHour; h < maxHour; h++) {
    const lbl = document.createElement("div");
    lbl.className = "timeline-hour-label";
    lbl.textContent = `${String(h).padStart(2, "0")}:00`;
    hoursCol.appendChild(lbl);
  }
  bodyGrid.appendChild(hoursCol);

  weekDays.forEach(wd => {
    const dayCol = document.createElement("div");
    dayCol.className = `timeline-day-col ${wd.isToday ? "today-col" : ""}`;
    dayCol.style.height = `${totalHeight}px`;

    const dayEvents = allWeekEvents.filter(ev => ev.date === wd.dateStr);

    if (showFreeSlots) {
      const freeSlots = computeFreeSlotsForDay(dayEvents, wd.dateStr, 6, 22, 30);
      freeSlots.forEach(slot => {
        const top = ((slot.startMin - minHour * 60) / 60) * HOUR_HEIGHT + 2;
        const height = Math.max(22, ((slot.endMin - slot.startMin) / 60) * HOUR_HEIGHT - 4);
        const freeCard = document.createElement("div");
        freeCard.className = "cal-free-slot-card";
        freeCard.style.top = `${top}px`;
        freeCard.style.height = `${height}px`;
        freeCard.style.left = "2px";
        freeCard.style.width = "calc(100% - 4px)";
        freeCard.dataset.freeSlot = JSON.stringify(slot);
        freeCard.title = `${slot.start_time} – ${slot.end_time}`;
        freeCard.innerHTML = `<div class="cal-free-time">${slot.start_time} – ${slot.end_time}</div>`;
        dayCol.appendChild(freeCard);
      });
    }

    // Các lịch bận đặt theo trục phút + chia cột khi giao nhau
    const positioned = assignTimelineColumns(dayEvents);
    positioned.forEach(({ ev, startMin, endMin, colIndex, colCount }) => {
      const top = ((startMin - minHour * 60) / 60) * HOUR_HEIGHT + 1;
      const height = Math.max(22, ((endMin - startMin) / 60) * HOUR_HEIGHT - 2);
      const pctWidth = 100 / colCount;
      const card = document.createElement("div");
      card.className = `cal-event-card ${getCategoryClass(ev.category)}`;
      card.style.top = `${top}px`;
      card.style.height = `${height}px`;
      card.style.left = `calc(${colIndex * pctWidth}% + 2px)`;
      card.style.width = `calc(${pctWidth}% - 4px)`;
      card.title = `${ev.title} (${trimTime(ev.start_time)} - ${trimTime(ev.end_time)})${ev.location ? " • " + ev.location : ""}`;
      card.innerHTML = `
        <div class="cal-event-title">${esc(ev.title)}</div>
        <div class="cal-event-time">${trimTime(ev.start_time)} - ${trimTime(ev.end_time)}</div>
        ${ev.location && height >= 48 ? `<div class="cal-event-loc"><i class="fa-solid fa-location-dot" style="font-size:9px"></i> ${esc(ev.location)}</div>` : ""}
      `;
      dayCol.appendChild(card);
    });

    bodyGrid.appendChild(dayCol);
  });

  grid.appendChild(bodyGrid);
}

function renderTodaySummary(todayEvents) {
  const list = $("#todaySummaryList");
  const countBadge = $("#todayCountBadge");
  if (!list) return;

  if (countBadge) countBadge.textContent = `${todayEvents.length} mục`;

  if (!todayEvents.length) {
    list.innerHTML = `
      <div style="text-align: center; padding: 20px 8px; color: var(--text-light);">
        <i class="fa-solid fa-calendar-check" style="font-size: 28px; color: #cbd5e1; margin-bottom: 6px;"></i>
        <p style="font-size: 13px; font-weight: 600; color: var(--text-secondary);">Hôm nay chưa có lịch</p>
        <p style="font-size: 11.5px;">Bạn có thể nghỉ ngơi hoặc thêm lịch mới.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = todayEvents.map(ev => {
    let catClass = "class";
    if (ev.category === "work") catClass = "work";
    else if (ev.category === "personal") catClass = "personal";
    else if (ev.category === "extra_class") catClass = "extra";

    return `
      <div class="widget-event-badge ${catClass}">
        <div class="badge-event-title">${esc(ev.title)}</div>
        <div class="badge-event-meta">
          <span><i class="fa-regular fa-clock"></i> ${trimTime(ev.start_time)} - ${trimTime(ev.end_time)}</span>
          ${ev.location ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(ev.location)}</span>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

function renderTodayFreeSlots(freeSlots, totalMinutes) {
  const list = $("#todayFreeSlotsList");
  const badge = $("#freeTotalBadge");
  if (!list) return;

  if (badge) badge.textContent = formatDuration(totalMinutes) + " rảnh";

  if (!freeSlots.length) {
    list.innerHTML = `
      <p style="font-size: 12px; color: var(--text-light); text-align: center; padding: 8px 0;">
        Lịch hôm nay không có khoảng trống từ 30 phút trở lên.
      </p>
    `;
    return;
  }

  list.innerHTML = `
    <p style="font-size: 12px; color: var(--text-muted); text-align: center; padding: 10px 6px;">
      Nhấn nút "Gợi ý thời gian rảnh" phía trên lịch tuần để xem các khoảng trống.
    </p>
  `;
}

function renderTodayFullList(todayEvents) {
  const container = $("#todayFullList");
  if (!container) return;

  const todayStr = toISODate(new Date());
  const events = todayEvents || [];
  const { minHour, maxHour } = computeHourBounds(events, 6, 22);
  const HOUR_HEIGHT = 54;
  const totalHeight = (maxHour - minHour) * HOUR_HEIGHT;

  let hoursHtml = "";
  for (let h = minHour; h < maxHour; h++) {
    hoursHtml += `<div class="timeline-hour-label">${String(h).padStart(2, "0")}:00</div>`;
  }

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <div style="font-size:13px;font-weight:600;color:var(--text-secondary);">
        <i class="fa-solid fa-calendar-day" style="color:var(--primary)"></i>
        ${formatFullDate(todayStr)} • <strong>${events.length}</strong> lịch bận
      </div>
      <a href="/schedules" class="btn btn-outline btn-sm"><i class="fa-solid fa-plus"></i> Quản lý lịch trình</a>
    </div>
    <div class="today-timeline-wrapper">
      <div class="today-timeline-header">
        <div style="text-align:center;font-size:12px;font-weight:700;color:var(--primary);border-right:1px solid var(--border-color);">Giờ</div>
        <div style="padding:0 12px;font-size:12.5px;font-weight:700;color:var(--text-main);">Trục thời gian chi tiết hôm nay</div>
      </div>
      <div class="today-timeline-body">
        <div class="timeline-hours-col">${hoursHtml}</div>
        <div class="today-timeline-col" id="todayTimelineCol" style="height:${totalHeight}px;"></div>
      </div>
    </div>
  `;

  const col = $("#todayTimelineCol");
  if (!col) return;

  if (showFreeSlots) {
    const freeSlots = computeFreeSlotsForDay(events, todayStr, 6, 22, 30);
    freeSlots.forEach(slot => {
      const top = ((slot.startMin - minHour * 60) / 60) * HOUR_HEIGHT + 2;
      const height = Math.max(24, ((slot.endMin - slot.startMin) / 60) * HOUR_HEIGHT - 4);
      const freeEl = document.createElement("div");
      freeEl.className = "cal-free-slot-card";
      freeEl.style.top = `${top}px`;
      freeEl.style.height = `${height}px`;
      freeEl.style.left = "4px";
      freeEl.style.width = "calc(100% - 8px)";
      freeEl.dataset.freeSlot = JSON.stringify(slot);
      freeEl.title = `${slot.start_time} – ${slot.end_time}`;
      freeEl.innerHTML = `<div class="cal-free-time" style="font-size:12px;">${slot.start_time} – ${slot.end_time}</div>`;
      col.appendChild(freeEl);
    });
  }

  const positioned = assignTimelineColumns(events);
  positioned.forEach(({ ev, startMin, endMin, colIndex, colCount }) => {
    const top = ((startMin - minHour * 60) / 60) * HOUR_HEIGHT + 2;
    const height = Math.max(28, ((endMin - startMin) / 60) * HOUR_HEIGHT - 4);
    const pctWidth = 100 / colCount;
    const catCls = getCategoryClass(ev.category);
    const card = document.createElement("div");
    card.className = `cal-event-card today-event-card ${catCls}`;
    card.style.top = `${top}px`;
    card.style.height = `${height}px`;
    card.style.left = `calc(${colIndex * pctWidth}% + 4px)`;
    card.style.width = `calc(${pctWidth}% - 8px)`;
    card.title = `${ev.title} (${trimTime(ev.start_time)} - ${trimTime(ev.end_time)})`;
    card.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
        <span class="cal-event-title">${esc(ev.title)}</span>
        <span class="cal-event-time">${trimTime(ev.start_time)} – ${trimTime(ev.end_time)}</span>
      </div>
      ${height >= 42 ? `<div class="cal-event-loc">${esc(CATEGORIES[ev.category] || ev.category)}${ev.location ? ` • <i class="fa-solid fa-location-dot"></i> ${esc(ev.location)}` : ""}</div>` : ""}
    `;
    col.appendChild(card);
  });
}

function initFreeSlotModal() {
  const modal = $("#freeSlotModal");
  if (!modal) return;
  const closeFn = () => modal.classList.remove("active");
  $("#btnCloseFreeModal")?.addEventListener("click", closeFn);
  $("#btnOkFreeModal")?.addEventListener("click", closeFn);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeFn();
  });

  document.addEventListener("click", (e) => {
    const card = e.target.closest("[data-free-slot]");
    if (!card) return;
    e.stopPropagation();
    try {
      openFreeSlotDetail(JSON.parse(card.dataset.freeSlot));
    } catch (err) {}
  });
}

function openFreeSlotDetail(slot) {
  const modal = $("#freeSlotModal");
  const body = $("#freeSlotModalBody");
  if (!modal || !body) return;

  const suggestions = getFreeActivityList(slot);
  body.innerHTML = `
    <div style="background:#ecfdf5;border:1px solid #86efac;border-radius:10px;padding:14px 16px;margin-bottom:14px;">
      <div style="font-size:12px;font-weight:600;color:#15803d;margin-bottom:4px;">
        <i class="fa-regular fa-calendar"></i> ${formatFullDate(slot.date)}
      </div>
      <div style="font-size:20px;font-weight:800;color:#166534;">
        ${slot.start_time} – ${slot.end_time}
      </div>
      <div style="font-size:12.5px;color:#15803d;margin-top:4px;">
        Tổng thời lượng rảnh: <strong>${formatDuration(slot.duration_minutes)}</strong> (không trùng lịch học, học thêm, làm thêm hay cá nhân)
      </div>
    </div>
    <div style="font-size:13px;font-weight:700;color:var(--text-main);margin-bottom:8px;">
      Gợi ý hoạt động nhẹ nhàng phù hợp:
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${suggestions.map(item => `
        <div style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:#f8fafc;border:1px solid var(--border-color);border-radius:8px;font-size:13px;color:var(--text-secondary);">
          <i class="fa-solid ${item.icon}" style="color:#16a34a;margin-top:2px;"></i>
          <span>${esc(item.text)}</span>
        </div>
      `).join("")}
    </div>
    <p style="font-size:11.5px;color:var(--text-muted);margin-top:12px;">
      <i class="fa-solid fa-circle-info"></i> Thông tin chỉ mang tính gợi ý, không tự động thay đổi lịch trình đã lưu của bạn.
    </p>
  `;
  modal.classList.add("active");
}

function initMiniCalendar() {
  $("#calPrevMonth").addEventListener("click", () => {
    miniCalCurrentMonth.setMonth(miniCalCurrentMonth.getMonth() - 1);
    renderMiniCalendar();
  });

  $("#calNextMonth").addEventListener("click", () => {
    miniCalCurrentMonth.setMonth(miniCalCurrentMonth.getMonth() + 1);
    renderMiniCalendar();
  });
}

function renderMiniCalendar() {
  const title = $("#miniCalTitle");
  const grid = $("#miniCalDays");
  if (!title || !grid) return;

  const year = miniCalCurrentMonth.getFullYear();
  const month = miniCalCurrentMonth.getMonth();

  const monthNames = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
  title.textContent = `${monthNames[month]}, ${year}`;

  const firstDay = new Date(year, month, 1).getDay();
  const startOffset = firstDay === 0 ? 6 : firstDay - 1;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

  const eventDates = new Set(allWeekEvents.map(e => e.date));

  let html = "";
  for (let i = 0; i < startOffset; i++) {
    html += '<div class="mini-cal-cell empty"></div>';
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const isToday = isCurrentMonth && today.getDate() === day;
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const hasEvent = eventDates.has(dateStr);

    html += `<div class="mini-cal-cell ${isToday ? "today" : ""} ${hasEvent ? "has-event" : ""}" data-date="${dateStr}">${day}</div>`;
  }

  grid.innerHTML = html;
}
