/**
 * Class Optima - Shift Suggestions Controller
 * Hiển thị khoảng thời gian rảnh dưới dạng thẻ, không có nút chấp nhận/từ chối
 */

let sugList = [];
let selectedSugId = null;

document.addEventListener("DOMContentLoaded", () => {
    $("#filterForm").addEventListener("submit", (e) => {
        e.preventDefault();
        loadSuggestions();
    });

    $("#btnResetFilter").addEventListener("click", () => {
        $("#g_date").value = "";
        loadSuggestions();
    });

    $("#btnGenerateSuggestions").addEventListener("click", generateSuggestions);

    // Event delegation on suggestions grid
    $("#suggestionsGrid").addEventListener("click", (e) => {
        const card = e.target.closest(".sug-card");
        if (card && card.dataset.id) {
            selectSuggestion(card.dataset.id);
        }
    });

    loadSuggestions();
});

async function loadSuggestions() {
    const date = $("#g_date").value;
    const grid = $("#suggestionsGrid");
    const countTitle = $("#sugCountTitle");

    grid.innerHTML = `
        <div class="empty-state">
            <div class="empty-state-icon"><i class="fa-solid fa-spinner fa-spin"></i></div>
            <div class="empty-state-title">Đang quét thời gian rảnh...</div>
        </div>
    `;

    try {
        sugList = await API.get(URL_API.suggestions, { date }) || [];
        renderSuggestionCards(sugList);
        countTitle.textContent = `Đang hiển thị ${sugList.length} ca rảnh được đề xuất`;

        // If a suggestion was selected, re-select or select the first one
        if (sugList.length > 0) {
            const idToSelect = selectedSugId && sugList.some(s => String(s.id) === String(selectedSugId))
                ? selectedSugId
                : sugList[0].id;
            selectSuggestion(idToSelect);
        } else {
            resetDetailSection();
        }
    } catch (err) {
        showMsg($("#sugMsg"), err.message || "Không thể tải danh sách gợi ý.", "er");
        grid.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon"><i class="fa-solid fa-triangle-exclamation" style="color:var(--danger)"></i></div>
                <div class="empty-state-title">Lỗi kết nối máy chủ</div>
                <div class="empty-state-text">${esc(err.message)}</div>
            </div>
        `;
    }
}

function renderSuggestionCards(list) {
    const grid = $("#suggestionsGrid");
    if (!grid) return;

    if (!list.length) {
        grid.innerHTML = `
            <div class="empty-state card" style="grid-column: 1 / -1;">
                <div class="empty-state-icon"><i class="fa-solid fa-wand-magic-sparkles" style="color:#cbd5e1"></i></div>
                <div class="empty-state-title">Chưa có ca làm nào được gợi ý</div>
                <div class="empty-state-text">
                    Hãy bấm nút "Tìm thời gian rảnh mới" ở góc trên để hệ thống tự động quét lịch học và đề xuất các ca làm phù hợp nhất cho bạn.
                </div>
                <button class="btn btn-primary btn-sm" onclick="generateSuggestions()">
                    <i class="fa-solid fa-wand-magic-sparkles"></i> Tìm thời gian rảnh mới
                </button>
            </div>
        `;
        return;
    }

    grid.innerHTML = list.map(item => {
        const isSelected = String(item.id) === String(selectedSugId);
        const score = item.score != null ? Math.round(item.score) : 100;
        const isOptimal = score >= 90;

        return `
            <div class="sug-card ${isSelected ? 'selected' : ''}" data-id="${item.id}">
                <div class="sug-card-header">
                    <div>
                        <div class="sug-weekday"><i class="fa-regular fa-calendar-check" style="color:var(--primary); margin-right:4px"></i> ${esc(item.weekday)}</div>
                        <div style="font-size:12px;color:var(--text-muted)">${formatDateVN(item.date)}</div>
                    </div>
                    <span class="sug-score-badge">
                        <i class="fa-solid fa-star" style="color:#f59e0b"></i> ${score}% phù hợp
                    </span>
                </div>

                <div class="sug-card-time">
                    ${trimTime(item.start_time)} – ${trimTime(item.end_time)}
                </div>

                <div class="sug-card-details">
                    <div class="sug-detail-row">
                        <span><i class="fa-regular fa-clock"></i> Tổng thời lượng:</span>
                        <strong>${formatDuration(item.duration_minutes)}</strong>
                    </div>
                    ${isOptimal ? `
                        <div class="sug-detail-row" style="color:var(--success-text)">
                            <span><i class="fa-solid fa-circle-check" style="color:var(--success)"></i> Đánh giá:</span>
                            <span style="font-weight:600">Khung giờ tối ưu</span>
                        </div>
                    ` : ''}
                </div>

                <div style="margin-top:10px;padding-top:10px;border-top:1px solid #f1f5f9;display:flex;flex-direction:column;gap:8px;">
                    <button type="button" class="btn btn-primary btn-sm btn-add-schedule" data-id="${item.id}" style="width:100%;font-size:12px;padding:6px 10px;">
                        <i class="fa-solid fa-calendar-plus"></i> Thêm vào lịch trình
                    </button>
                    <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--text-muted)">
                        <span>${isSelected ? '<strong style="color:var(--primary)"><i class="fa-solid fa-eye"></i> Đang xem đối chiếu</strong>' : 'Nhấn để xem chi tiết đối chiếu'}</span>
                        <i class="fa-solid fa-chevron-right" style="font-size:10px"></i>
                    </div>
                </div>
            </div>
        `;
    }).join("");
}

async function selectSuggestion(id) {
    selectedSugId = id;

    // Highlight card
    $$(".sug-card").forEach(c => {
        c.classList.toggle("selected", String(c.dataset.id) === String(id));
    });

    try {
        const detail = await API.get(`${URL_API.suggestions}/${id}`);
        if (!detail) return;

        renderDetailCard(detail);
        await renderReferenceSchedule(detail.date, detail);
    } catch (err) {
        toast("Không thể tải chi tiết ca gợi ý.", "er");
    }
}

function renderDetailCard(item) {
    const container = $("#detailCardContent");
    if (!container) return;

    container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px">
            <div style="background:var(--primary-light);padding:16px;border-radius:var(--radius-md);border:1px solid var(--primary-border)">
                <div style="font-size:12px;font-weight:600;color:var(--primary);text-transform:uppercase;letter-spacing:0.04em">Khung giờ gợi ý</div>
                <div style="font-size:24px;font-weight:800;color:var(--primary);margin:4px 0">
                    ${trimTime(item.start_time)} – ${trimTime(item.end_time)}
                </div>
                <div style="font-size:13px;color:var(--text-secondary)">
                    <strong>${esc(item.weekday)}, ngày ${formatDateVN(item.date)}</strong> • Thời lượng: <strong>${formatDuration(item.duration_minutes)}</strong>
                </div>
            </div>

            <div style="padding:14px;background:#f8fafc;border:1px solid var(--border-color);border-radius:var(--radius-md)">
                <div style="font-size:13px;margin-bottom:6px">
                    <i class="fa-solid fa-arrows-left-right-to-line" style="color:var(--primary);margin-right:6px"></i>
                    <strong>Khoảng thời gian trống khả dụng:</strong>
                    <span style="font-weight:700;color:var(--text-primary)">
                        ${trimTime(item.free_start_time)} – ${trimTime(item.free_end_time)}
                    </span>
                </div>
                <div style="font-size:12px;color:var(--text-secondary);line-height:1.5">
                    Hệ thống đã kiểm tra toàn bộ lịch học và việc cá nhân của bạn trong ngày này. Ca làm hoàn toàn nằm trong khoảng trống và không xung đột thời gian.
                </div>
            </div>

            <button type="button" class="btn btn-primary btn-add-schedule" data-id="${item.id}" style="width:100%;margin-top:4px;">
                <i class="fa-solid fa-calendar-plus"></i> Thêm ca làm này vào lịch trình
            </button>
        </div>
    `;
}

async function renderReferenceSchedule(dateStr, currentSug) {
    const container = $("#referenceScheduleList");
    if (!container) return;

    container.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:16px">Đang tải lịch trình đối chiếu...</p>';

    try {
        const schedules = await API.get(URL_API.schedules, { date: dateStr }) || [];

        // Build composite timeline items
        const timeline = schedules.map(s => ({
            type: "schedule",
            startMin: toMinutes(s.start_time),
            endMin: toMinutes(s.end_time),
            data: s
        }));

        // Add current suggested shift into timeline
        if (currentSug) {
            timeline.push({
                type: "suggestion",
                startMin: toMinutes(currentSug.start_time),
                endMin: toMinutes(currentSug.end_time),
                data: currentSug
            });
        }

        timeline.sort((a, b) => a.startMin - b.startMin);

        if (!timeline.length) {
            container.innerHTML = '<p style="color:var(--text-muted);padding:14px">Ngày này bạn chưa có lịch trình nào.</p>';
            return;
        }

        container.innerHTML = timeline.map(item => {
            if (item.type === "suggestion") {
                return `
                    <div style="padding:10px 14px;border-radius:var(--radius-md);background:var(--event-study-bg);border:2px dashed #f59e0b;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between">
                        <div style="display:flex;align-items:center;gap:10px">
                            <span class="badge" style="background:#f59e0b;color:white"><i class="fa-solid fa-wand-magic-sparkles"></i> Ca gợi ý</span>
                            <span style="font-weight:700;font-size:13px;color:var(--event-study-text)">Khung giờ làm thêm đề xuất</span>
                        </div>
                        <span style="font-weight:700;font-size:13px;color:var(--event-study-text)">
                            ${trimTime(item.data.start_time)} – ${trimTime(item.data.end_time)}
                        </span>
                    </div>
                `;
            } else {
                const s = item.data;
                return `
                    <div class="schedule-item-card cat-${s.category}" style="margin-bottom:8px;padding:8px 12px">
                        <div class="item-left">
                            <div class="item-time-pill" style="min-width:85px;padding:4px 8px">
                                <span class="item-time-range" style="font-size:12px">${trimTime(s.start_time)} – ${trimTime(s.end_time)}</span>
                            </div>
                            <div class="item-main-content">
                                <div class="item-title" style="font-size:13px">${esc(s.title)}</div>
                                <div class="item-meta" style="font-size:11px">
                                    ${CATEGORY_BADGES[s.category] || ""}
                                    ${s.location ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(s.location)}</span>` : ""}
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            }
        }).join("");
    } catch (err) {
        container.innerHTML = `<p style="color:var(--danger-text);padding:14px">Không thể tải lịch trình đối chiếu: ${esc(err.message)}</p>`;
    }
}

function resetDetailSection() {
    $("#detailCardContent").innerHTML = `
        <p style="color: var(--text-muted); text-align: center; padding: 20px 0;">
            Chưa có ca làm nào được chọn.
        </p>
    `;
    $("#referenceScheduleList").innerHTML = `
        <p style="color: var(--text-muted); text-align: center; padding: 20px 0;">
            Chưa có dữ liệu đối chiếu.
        </p>
    `;
}

async function generateSuggestions() {
    const btn = $("#btnGenerateSuggestions");
    const msg = $("#sugMsg");

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang phân tích lịch trình...';
    showMsg(msg, "Đang phân tích thời khóa biểu 7 ngày tới để tìm các khoảng thời gian trống...", "info");

    try {
        const res = await API.post(URL_API.suggestionsGenerate);
        showMsg(msg, `🎉 Đã tạo thành công ${res.count} khoảng thời gian rảnh phù hợp với yêu cầu của bạn!`, "ok");
        toast(`Đã tìm thấy ${res.count} khung giờ gợi ý!`, "ok");
        selectedSugId = null;
        await loadSuggestions();
    } catch (err) {
        showMsg(msg, err.message || "Không thể tìm gợi ý ca làm. Hãy kiểm tra xem bạn đã lưu Yêu cầu làm thêm chưa.", "er");
        toast(err.message || "Lỗi tạo gợi ý.", "er");
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Tìm thời gian rảnh mới';
    }
}

// Handle Add Suggestion to Schedule
document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-add-schedule");
    if (!btn) return;
    e.stopPropagation();
    const sugId = btn.dataset.id;
    if (!sugId) return;

    confirmAction("Bạn có chắc chắn muốn thêm ca làm này vào lịch trình cá nhân không?", async () => {
        const origText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang thêm...';
        try {
            const res = await API.post(URL_API.suggestionAddToSchedule(sugId));
            toast(res?.message || "Đã thêm ca làm vào lịch trình thành công!", "ok");
            if (selectedSugId) {
                await selectSuggestion(selectedSugId);
            }
        } catch (err) {
            if (err.status === 409) {
                showMsg($("#sugAlert"), err.message, "er");
                confirmConflict(err.message, async () => {
                    try {
                        const resForce = await API.post(URL_API.suggestionAddToSchedule(sugId), { force: true });
                        showMsg($("#sugAlert"), "");
                        toast(resForce?.message || "Đã thêm ca làm vào lịch trình thành công!", "ok");
                        if (selectedSugId) await selectSuggestion(selectedSugId);
                    } catch (err2) {
                        toast(err2.message || "Không thể thêm ca làm vào lịch trình.", "er");
                    }
                });
                return;
            }
            const errText = err.message || "Không thể thêm ca làm vào lịch trình.";
            showMsg($("#sugAlert"), errText, "er");
            toast(errText, "er");
        } finally {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    }, "Thêm vào lịch trình");
});

