import os
import csv
import io
from datetime import datetime, date, timedelta, time

from dotenv import load_dotenv
from flask import Flask, render_template, request, redirect, url_for, session, jsonify, send_file
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import URL, text
from werkzeug.security import generate_password_hash, check_password_hash

load_dotenv()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "change-this-secret-key")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

# Giữ nguyên cấu trúc kết nối MySQL đang dùng trong dự án cũ.
db_user = os.getenv("DB_USER", "root")
db_password = os.getenv("DB_PASSWORD", "")
db_host = os.getenv("DB_HOST", "127.0.0.1")
db_port = int(os.getenv("DB_PORT", "3306"))
db_name = os.getenv("DB_NAME", "student_time_manager")

app.config["SQLALCHEMY_DATABASE_URI"] = URL.create(
    drivername="mysql+pymysql",
    username=db_user,
    password=db_password,
    host=db_host,
    port=db_port,
    database=db_name,
    query={"charset": "utf8mb4"},
)
db = SQLAlchemy(app)

DAYS_VI = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
VALID_TYPES = {"class", "extra_class", "work", "personal"}
TIME_RANGES = {"Sáng": (6, 12), "Chiều": (12, 18), "Tối": (18, 22)}


def api_ok(data=None, status=200):
    return jsonify({"data": data}), status


def api_error(message, status=400, errors=None):
    body = {"message": message}
    if errors is not None:
        body["errors"] = errors
    return jsonify(body), status


def current_user_id():
    return session.get("user_id")


def login_required_api():
    if not current_user_id():
        return api_error("Bạn cần đăng nhập để tiếp tục.", 401)
    return None


def parse_datetime(value):
    if isinstance(value, datetime):
        return value
    if not value:
        raise ValueError("Thiếu ngày giờ.")
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).replace(tzinfo=None)


def parse_date(value):
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    return date.fromisoformat(str(value))


def dt_text(value):
    return value.strftime("%Y-%m-%d %H:%M") if value else None


def time_text(value):
    return value.strftime("%H:%M") if value else None


def schedule_dict(row):
    start = row["start_time"]
    end = row["end_time"]
    return {
        "id": row["schedule_id"],
        "title": row["title"],
        "category": row["schedule_type"],
        "date": start.strftime("%Y-%m-%d"),
        "start_time": start.strftime("%H:%M"),
        "end_time": end.strftime("%H:%M"),
        "start_datetime": dt_text(start),
        "end_datetime": dt_text(end),
        "location": row["location"] or "",
        "note": row["note"] or "",
    }


def suggestion_dict(row):
    start = row["start_time"]
    end = row["end_time"]
    return {
        "id": row["suggestion_id"],
        "date": start.strftime("%Y-%m-%d"),
        "date_label": start.strftime("%d/%m/%Y"),
        "weekday": DAYS_VI[start.weekday()],
        "start_time": start.strftime("%H:%M"),
        "end_time": end.strftime("%H:%M"),
        "duration_minutes": int((end - start).total_seconds() // 60),
        "score": float(row["score"] or 0),
    }


def get_owned_schedule(schedule_id, user_id):
    return db.session.execute(text("""
        SELECT * FROM schedules
        WHERE schedule_id = :schedule_id AND user_id = :user_id
    """), {"schedule_id": schedule_id, "user_id": user_id}).mappings().first()


def find_schedule_conflict(user_id, start_dt, end_dt, exclude_schedule_id=None):
    """Kiểm tra xem khoảng [start_dt, end_dt) có giao với lịch nào hiện có của user không.
    Hai lịch tiếp nối (end == start) không tính là trùng."""
    sql = """
        SELECT schedule_id, title, schedule_type, start_time, end_time
        FROM schedules
        WHERE user_id = :uid AND start_time < :end_dt AND end_time > :start_dt
    """
    params = {"uid": user_id, "start_dt": start_dt, "end_dt": end_dt}
    if exclude_schedule_id is not None:
        sql += " AND schedule_id <> :exclude_id"
        params["exclude_id"] = exclude_schedule_id
    sql += " ORDER BY start_time LIMIT 1"
    return db.session.execute(text(sql), params).mappings().first()


def format_conflict_message(conflict):
    st = conflict["start_time"]
    et = conflict["end_time"]
    return (
        f"Trùng lịch với '{conflict['title']}' vào ngày {st.strftime('%d/%m/%Y')} "
        f"({st.strftime('%H:%M')} - {et.strftime('%H:%M')}). Không thể lưu lịch bị trùng."
    )


# -------------------------
# Trang HTML
# -------------------------
@app.route("/")
def home():
    return redirect(url_for("dashboard_page") if current_user_id() else url_for("login_page"))


@app.route("/login")
def login_page():
    if current_user_id():
        return redirect(url_for("dashboard_page"))
    return render_template("login.html", initial_tab="login")


@app.route("/register")
def register_page():
    if current_user_id():
        return redirect(url_for("dashboard_page"))
    return render_template("login.html", initial_tab="register")


@app.route("/dashboard")
def dashboard_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("dashboard.html")


@app.route("/schedules")
def schedules_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("schedules.html")


@app.route("/timetable")
def timetable_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("timetable.html")


@app.route("/part-time")
def part_time_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    tab = request.args.get("tab", "requirements")
    return render_template("part_time.html", initial_tab="suggestions" if tab == "suggestions" else "requirements")


@app.route("/job-requirements")
def job_requirements_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("part_time.html", initial_tab="requirements")


@app.route("/suggestions")
def suggestions_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("part_time.html", initial_tab="suggestions")


@app.route("/profile")
def profile_page():
    if not current_user_id():
        return redirect(url_for("login_page"))
    return render_template("profile.html")


# -------------------------
# API tài khoản
# -------------------------
@app.post("/api/auth/register")
def api_register():
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if not full_name or not email or not password:
        return api_error("Vui lòng nhập đầy đủ họ tên, email và mật khẩu.")
    if len(full_name) > 100 or len(email) > 100:
        return api_error("Họ tên hoặc email vượt quá độ dài cho phép.")
    if len(password) < 6:
        return api_error("Mật khẩu phải có ít nhất 6 ký tự.")
    exists = db.session.execute(text("SELECT user_id FROM users WHERE email=:email"), {"email": email}).first()
    if exists:
        return api_error("Email này đã được đăng ký.", 409)
    try:
        db.session.execute(text("""
            INSERT INTO users (full_name, email, password_hash)
            VALUES (:full_name, :email, :password_hash)
        """), {"full_name": full_name, "email": email, "password_hash": generate_password_hash(password)})
        db.session.commit()
        return api_ok({"full_name": full_name, "email": email}, 201)
    except Exception:
        db.session.rollback()
        app.logger.exception("Register error")
        return api_error("Không thể tạo tài khoản. Vui lòng thử lại.", 500)


@app.post("/api/auth/login")
def api_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    user = db.session.execute(text("""
        SELECT user_id, full_name, email, password_hash FROM users WHERE email=:email
    """), {"email": email}).mappings().first()
    if not user or not check_password_hash(user["password_hash"], password):
        return api_error("Email hoặc mật khẩu không chính xác.", 401)
    session.clear()
    session["user_id"] = user["user_id"]
    session["full_name"] = user["full_name"]
    return api_ok({"id": user["user_id"], "full_name": user["full_name"], "email": user["email"]})


@app.post("/api/auth/logout")
def api_logout():
    session.clear()
    return api_ok(None)


# -------------------------
# API Dashboard
# -------------------------
@app.get("/api/dashboard")
def api_dashboard():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    today = date.today()
    day_start = datetime.combine(today, time(6, 0))
    day_end = datetime.combine(today, time(22, 0))
    rows = db.session.execute(text("""
        SELECT * FROM schedules
        WHERE user_id=:uid AND start_time < :day_end AND end_time > :day_start
        ORDER BY start_time
    """), {"uid": uid, "day_start": day_start, "day_end": day_end}).mappings().all()
    now = datetime.now()
    next_row = next((r for r in rows if r["end_time"] > now), None)
    # Tính thời gian rảnh bằng cách hợp nhất các khoảng bận, tránh trừ trùng.
    busy = []
    for r in rows:
        a, b = max(r["start_time"], day_start), min(r["end_time"], day_end)
        if b > a:
            busy.append((a, b))
    busy.sort()
    merged = []
    for a, b in busy:
        if not merged or a > merged[-1][1]:
            merged.append([a, b])
        else:
            merged[-1][1] = max(merged[-1][1], b)
    busy_minutes = sum(int((b-a).total_seconds() // 60) for a, b in merged)
    
    # Danh sách các khoảng thời gian rảnh trong ngày (tối thiểu 30 phút)
    free_slots = []
    cursor = day_start
    for a, b in merged:
        if a > cursor:
            diff_m = int((a - cursor).total_seconds() // 60)
            if diff_m >= 30:
                free_slots.append({
                    "start_time": cursor.strftime("%H:%M"),
                    "end_time": a.strftime("%H:%M"),
                    "duration_minutes": diff_m
                })
        cursor = max(cursor, b)
    if day_end > cursor:
        diff_m = int((day_end - cursor).total_seconds() // 60)
        if diff_m >= 30:
            free_slots.append({
                "start_time": cursor.strftime("%H:%M"),
                "end_time": day_end.strftime("%H:%M"),
                "duration_minutes": diff_m
            })

    user = db.session.execute(text("SELECT full_name FROM users WHERE user_id=:uid"), {"uid": uid}).mappings().first()
    sug_count = db.session.execute(text("SELECT COUNT(*) AS n FROM work_suggestions WHERE user_id=:uid"), {"uid": uid}).scalar() or 0
    stat_total = db.session.execute(text("SELECT COUNT(*) FROM schedules WHERE user_id=:uid"), {"uid": uid}).scalar() or 0
    stat_class = db.session.execute(text("SELECT COUNT(*) FROM schedules WHERE user_id=:uid AND schedule_type IN ('class', 'extra_class')"), {"uid": uid}).scalar() or 0
    stat_personal = db.session.execute(text("SELECT COUNT(*) FROM schedules WHERE user_id=:uid AND schedule_type='personal'"), {"uid": uid}).scalar() or 0
    stat_work = db.session.execute(text("SELECT COUNT(*) FROM schedules WHERE user_id=:uid AND schedule_type='work'"), {"uid": uid}).scalar() or 0

    # Lấy lịch trình tuần này cho bảng thời khóa biểu tuần
    start_of_week = today - timedelta(days=today.weekday())
    end_of_week = start_of_week + timedelta(days=7)
    week_start_dt = datetime.combine(start_of_week, time(0, 0))
    week_end_dt = datetime.combine(end_of_week, time(0, 0))
    week_rows = db.session.execute(text("""
        SELECT * FROM schedules
        WHERE user_id=:uid AND start_time >= :wstart AND start_time < :wend
        ORDER BY start_time
    """), {"uid": uid, "wstart": week_start_dt, "wend": week_end_dt}).mappings().all()

    today_items = [schedule_dict(r) for r in rows]
    next_item = schedule_dict(next_row) if next_row else None
    return api_ok({
        "full_name": user["full_name"] if user else session.get("full_name", "Sinh viên"),
        "today_schedules": today_items,
        "next_schedule": next_item,
        "free_minutes_today": max(0, 960 - busy_minutes),
        "free_slots_today": free_slots,
        "suggestion_count": int(sug_count),
        "stat_total": int(stat_total),
        "stat_class": int(stat_class),
        "stat_personal": int(stat_personal),
        "stat_work": int(stat_work),
        "week_schedules": [schedule_dict(r) for r in week_rows],
        "week_start": start_of_week.strftime("%Y-%m-%d"),
        "week_end": (end_of_week - timedelta(days=1)).strftime("%Y-%m-%d"),
    })


# -------------------------
# API lịch trình (theo ngày cụ thể)
# -------------------------
@app.get("/api/schedules")
def api_schedules_list():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    q = (request.args.get("q") or "").strip()
    category = (request.args.get("category") or "").strip()
    selected_date = (request.args.get("date") or "").strip()
    from_date = (request.args.get("from_date") or "").strip()
    to_date = (request.args.get("to_date") or "").strip()
    sql = "SELECT * FROM schedules WHERE user_id=:uid"
    params = {"uid": uid}
    if q:
        sql += " AND title LIKE :q"
        params["q"] = f"%{q}%"
    if category in VALID_TYPES:
        sql += " AND schedule_type=:category"
        params["category"] = category
    if selected_date:
        try:
            d = parse_date(selected_date)
            sql += " AND DATE(start_time)=:selected_date"
            params["selected_date"] = d
        except ValueError:
            return api_error("Ngày lọc không hợp lệ.")
    if from_date:
        try:
            sql += " AND DATE(start_time) >= :from_date"
            params["from_date"] = parse_date(from_date)
        except ValueError:
            pass
    if to_date:
        try:
            sql += " AND DATE(start_time) <= :to_date"
            params["to_date"] = parse_date(to_date)
        except ValueError:
            pass
    sql += " ORDER BY start_time"
    rows = db.session.execute(text(sql), params).mappings().all()
    return api_ok([schedule_dict(r) for r in rows])


@app.post("/api/schedules")
def api_schedules_create():
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    try:
        title = (data.get("title") or "").strip()
        category = data.get("category")
        d = parse_date(data.get("date"))
        start = datetime.combine(d, time.fromisoformat(data.get("start_time", "")))
        end = datetime.combine(d, time.fromisoformat(data.get("end_time", "")))
        if not title or len(title) > 150 or category not in VALID_TYPES or end <= start:
            return api_error("Thông tin lịch trình không hợp lệ.")
    except (ValueError, TypeError):
        return api_error("Vui lòng nhập ngày và giờ hợp lệ.")
    uid = current_user_id()
    if not data.get("force"):
        conflict = find_schedule_conflict(uid, start, end)
        if conflict:
            return api_error(format_conflict_message(conflict), 409)
    db.session.execute(text("""
        INSERT INTO schedules (user_id,title,schedule_type,start_time,end_time,location,note)
        VALUES (:uid,:title,:category,:start,:end,:location,:note)
    """), {"uid": uid, "title": title, "category": category, "start": start, "end": end,
          "location": (data.get("location") or "").strip() or None, "note": (data.get("note") or "").strip() or None})
    db.session.commit()
    new_id = db.session.execute(text("SELECT LAST_INSERT_ID()")).scalar()
    return api_ok({"id": int(new_id)}, 201)


@app.put("/api/schedules/<int:schedule_id>")
def api_schedules_update(schedule_id):
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    uid = current_user_id()
    if not get_owned_schedule(schedule_id, uid):
        return api_error("Không tìm thấy lịch trình.", 404)
    try:
        title = (data.get("title") or "").strip()
        category = data.get("category")
        d = parse_date(data.get("date"))
        start = datetime.combine(d, time.fromisoformat(data.get("start_time", "")))
        end = datetime.combine(d, time.fromisoformat(data.get("end_time", "")))
        if not title or len(title) > 150 or category not in VALID_TYPES or end <= start:
            return api_error("Thông tin lịch trình không hợp lệ.")
    except (ValueError, TypeError):
        return api_error("Vui lòng nhập ngày và giờ hợp lệ.")
    if not data.get("force"):
        conflict = find_schedule_conflict(uid, start, end, exclude_schedule_id=schedule_id)
        if conflict:
            return api_error(format_conflict_message(conflict), 409)
    db.session.execute(text("""
        UPDATE schedules SET title=:title,schedule_type=:category,start_time=:start,end_time=:end,
        location=:location,note=:note WHERE schedule_id=:sid AND user_id=:uid
    """), {"title": title, "category": category, "start": start, "end": end,
          "location": (data.get("location") or "").strip() or None,
          "note": (data.get("note") or "").strip() or None, "sid": schedule_id, "uid": uid})
    db.session.commit()
    return api_ok({"id": schedule_id})


@app.delete("/api/schedules/<int:schedule_id>")
def api_schedules_delete(schedule_id):
    auth = login_required_api()
    if auth:
        return auth
    db.session.execute(text("DELETE FROM schedules WHERE schedule_id=:sid AND user_id=:uid"),
                       {"sid": schedule_id, "uid": current_user_id()})
    db.session.commit()
    return api_ok(None)


# -------------------------
# API thời khóa biểu: nhập lịch cụ thể theo ngày
# -------------------------
def read_timetable_csv(file_storage, user_id=None, allow_conflicts=False):
    raw = file_storage.read().decode("utf-8-sig")
    if not raw.strip():
        raise ValueError("File CSV đang trống.")
    first = raw.splitlines()[0]
    delimiter = max([",", ";", "\t"], key=lambda x: first.count(x))
    reader = csv.DictReader(io.StringIO(raw), delimiter=delimiter)
    if not reader.fieldnames:
        raise ValueError("File CSV thiếu dòng tiêu đề.")
    reader.fieldnames = [(x or "").strip().lower() for x in reader.fieldnames]
    required = {"title", "start_time", "end_time"}
    if not required.issubset(set(reader.fieldnames)):
        raise ValueError("CSV cần các cột title, start_time, end_time; có thể thêm schedule_type, location, note.")
    output, errors = [], []
    for line, row in enumerate(reader, start=2):
        try:
            title = (row.get("title") or "").strip()
            if not title:
                raise ValueError("Thiếu tên môn học.")
            st = (row.get("start_time") or "").strip()
            en = (row.get("end_time") or "").strip()
            # Chấp nhận datetime ISO hoặc dạng YYYY-MM-DD HH:MM.
            start = datetime.fromisoformat(st.replace("T", " "))
            end = datetime.fromisoformat(en.replace("T", " "))
            if end <= start:
                raise ValueError("Giờ kết thúc phải sau giờ bắt đầu.")
            typ = (row.get("schedule_type") or "class").strip() or "class"
            if typ not in VALID_TYPES:
                raise ValueError("schedule_type không hợp lệ.")
            if typ != "class":
                raise ValueError("File thời khóa biểu chỉ nhận schedule_type=class.")
            if not allow_conflicts:
                if user_id is not None:
                    conflict = find_schedule_conflict(user_id, start, end)
                    if conflict:
                        errors.append({"line": line, "message": format_conflict_message(conflict), "type": "conflict"})
                        continue
                intra = next((prev for prev in output if prev["start_time"] < end and prev["end_time"] > start), None)
                if intra:
                    errors.append({
                        "line": line,
                        "message": (
                            f"Trùng lịch trong file CSV với '{intra['title']}' vào ngày "
                            f"{intra['start_time'].strftime('%d/%m/%Y')} "
                            f"({intra['start_time'].strftime('%H:%M')} - {intra['end_time'].strftime('%H:%M')})."
                        ),
                        "type": "conflict"
                    })
                    continue
            output.append({"title": title, "schedule_type": typ, "start_time": start, "end_time": end,
                           "location": (row.get("location") or "").strip() or None,
                           "note": (row.get("note") or "").strip() or None})
        except Exception as exc:
            errors.append({"line": line, "message": str(exc)})
    return output, errors


@app.get("/api/timetable")
def api_timetable_list():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    selected_date = (request.args.get("date") or "").strip()
    q = (request.args.get("q") or "").strip()
    sql = "SELECT * FROM schedules WHERE user_id=:uid AND schedule_type='class'"
    params = {"uid": uid}
    if selected_date:
        try:
            params["d"] = parse_date(selected_date)
            sql += " AND DATE(start_time)=:d"
        except ValueError:
            pass
    if q:
        sql += " AND title LIKE :q"
        params["q"] = f"%{q}%"
    sql += " ORDER BY start_time"
    rows = db.session.execute(text(sql), params).mappings().all()
    return api_ok([schedule_dict(r) for r in rows])


@app.post("/api/timetable")
def api_timetable_create():
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    try:
        title = (data.get("title") or "").strip()
        d = parse_date(data.get("date"))
        start = datetime.combine(d, time.fromisoformat(data.get("start_time", "")))
        end = datetime.combine(d, time.fromisoformat(data.get("end_time", "")))
        if not title or len(title) > 150 or end <= start:
            return api_error("Thông tin môn học không hợp lệ.")
    except (ValueError, TypeError):
        return api_error("Vui lòng nhập ngày và giờ hợp lệ.")
    uid = current_user_id()
    if not data.get("force"):
        conflict = find_schedule_conflict(uid, start, end)
        if conflict:
            return api_error(format_conflict_message(conflict), 409)
    db.session.execute(text("""
        INSERT INTO schedules (user_id, title, schedule_type, start_time, end_time, location, note)
        VALUES (:uid, :title, 'class', :start, :end, :location, :note)
    """), {"uid": uid, "title": title, "start": start, "end": end,
           "location": (data.get("location") or "").strip() or None,
           "note": (data.get("note") or "").strip() or None})
    db.session.commit()
    new_id = db.session.execute(text("SELECT LAST_INSERT_ID()")).scalar()
    return api_ok({"id": int(new_id)}, 201)


@app.post("/api/timetable/validate")
def api_timetable_validate():
    auth = login_required_api()
    if auth:
        return auth
    file = request.files.get("file")
    if not file or not file.filename.lower().endswith(".csv"):
        return api_error("Vui lòng chọn file CSV.")
    force = request.form.get("force") in ("1", "true", "True")
    try:
        rows, errors = read_timetable_csv(file, current_user_id(), allow_conflicts=force)
    except (UnicodeDecodeError, ValueError) as exc:
        return api_error(str(exc))
    return api_ok({"valid": not errors and bool(rows), "row_count": len(rows), "errors": errors})


@app.post("/api/timetable/import")
def api_timetable_import():
    auth = login_required_api()
    if auth:
        return auth
    file = request.files.get("file")
    if not file or not file.filename.lower().endswith(".csv"):
        return api_error("Vui lòng chọn file CSV.")
    force = request.form.get("force") in ("1", "true", "True")
    try:
        rows, errors = read_timetable_csv(file, current_user_id(), allow_conflicts=force)
    except (UnicodeDecodeError, ValueError) as exc:
        return api_error(str(exc))
    if errors or not rows:
        return api_error("File CSV có dữ liệu không hợp lệ.", 400, errors or [{"line": 0, "message": "Không có dòng dữ liệu."}])
    try:
        for row in rows:
            db.session.execute(text("""
                INSERT INTO schedules (user_id,title,schedule_type,start_time,end_time,location,note)
                VALUES (:uid,:title,:typ,:start,:end,:location,:note)
            """), {"uid": current_user_id(), "title": row["title"], "typ": row["schedule_type"],
                  "start": row["start_time"], "end": row["end_time"], "location": row["location"], "note": row["note"]})
        db.session.commit()
        return api_ok({"imported_count": len(rows)})
    except Exception:
        db.session.rollback()
        app.logger.exception("CSV import error")
        return api_error("Không thể lưu thời khóa biểu vào cơ sở dữ liệu.", 500)


@app.put("/api/timetable/<int:schedule_id>")
def api_timetable_update(schedule_id):
    auth = login_required_api()
    if auth:
        return auth
    row = get_owned_schedule(schedule_id, current_user_id())
    if not row or row["schedule_type"] != "class":
        return api_error("Không tìm thấy môn học.", 404)
    data = request.get_json(silent=True) or {}
    try:
        title = (data.get("title") or "").strip()
        d = parse_date(data.get("date"))
        start = datetime.combine(d, time.fromisoformat(data.get("start_time", "")))
        end = datetime.combine(d, time.fromisoformat(data.get("end_time", "")))
        if not title or end <= start:
            return api_error("Thông tin môn học không hợp lệ.")
    except (ValueError, TypeError):
        return api_error("Ngày hoặc giờ không hợp lệ.")
    if not data.get("force"):
        conflict = find_schedule_conflict(current_user_id(), start, end, exclude_schedule_id=schedule_id)
        if conflict:
            return api_error(format_conflict_message(conflict), 409)
    db.session.execute(text("""
        UPDATE schedules SET title=:title,start_time=:start,end_time=:end,location=:location
        WHERE schedule_id=:sid AND user_id=:uid AND schedule_type='class'
    """), {"title": title, "start": start, "end": end, "location": (data.get("location") or "").strip() or None,
          "sid": schedule_id, "uid": current_user_id()})
    db.session.commit()
    return api_ok({"id": schedule_id})


@app.delete("/api/timetable/<int:schedule_id>")
def api_timetable_delete(schedule_id):
    auth = login_required_api()
    if auth:
        return auth
    db.session.execute(text("DELETE FROM schedules WHERE schedule_id=:sid AND user_id=:uid AND schedule_type='class'"),
                       {"sid": schedule_id, "uid": current_user_id()})
    db.session.commit()
    return api_ok(None)


def get_week_range_for_date(target_date):
    start = target_date - timedelta(days=target_date.weekday())
    end = start + timedelta(days=6)
    return start, end


@app.get("/api/timetable/export/excel")
def api_timetable_export_excel():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    week_str = request.args.get("week_start")
    if week_str:
        try:
            d = datetime.strptime(week_str, "%Y-%m-%d").date()
        except ValueError:
            d = date.today()
    else:
        d = date.today()

    start_date, end_date = get_week_range_for_date(d)
    start_dt = datetime.combine(start_date, time(0, 0))
    end_dt = datetime.combine(end_date + timedelta(days=1), time(0, 0))

    rows = db.session.execute(text("""
        SELECT * FROM schedules
        WHERE user_id=:uid AND start_time < :end_dt AND end_time > :start_dt
        ORDER BY start_time ASC
    """), {"uid": uid, "start_dt": start_dt, "end_dt": end_dt}).mappings().all()

    user = db.session.execute(text("SELECT full_name FROM users WHERE user_id=:uid"), {"uid": uid}).mappings().first()
    student_name = user["full_name"] if user else "Sinh viên"

    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

    wb = Workbook()
    ws = wb.active
    ws.title = "ThoiKhoaBieu"

    title_font = Font(name="Calibri", size=15, bold=True, color="1E3A8A")
    sub_font = Font(name="Calibri", size=11, italic=True, color="475569")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    time_font = Font(name="Calibri", size=10, bold=True, color="334155")
    legend_font = Font(name="Calibri", size=10, bold=True, color="0F172A")
    header_fill = PatternFill(start_color="2563EB", end_color="2563EB", fill_type="solid")
    time_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

    type_styles = {
        "class": (
            PatternFill(start_color="E0F2FE", end_color="E0F2FE", fill_type="solid"),
            Font(name="Calibri", size=10, bold=True, color="0369A1")
        ),
        "extra_class": (
            PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
            Font(name="Calibri", size=10, bold=True, color="6B21A8")
        ),
        "work": (
            PatternFill(start_color="FFEDD5", end_color="FFEDD5", fill_type="solid"),
            Font(name="Calibri", size=10, bold=True, color="9A3412")
        ),
        "personal": (
            PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid"),
            Font(name="Calibri", size=10, bold=True, color="334155")
        ),
    }

    thin_side = Side(style="thin", color="CBD5E1")
    grid_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    center_wrap = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Row 1: Tiêu đề
    ws.merge_cells("A1:H1")
    ws["A1"] = "THỜI KHÓA BIỂU TUẦN - TIME"
    ws["A1"].font = title_font
    ws["A1"].alignment = center_wrap
    ws.row_dimensions[1].height = 28

    # Row 2: Thông tin sinh viên & Tuần
    ws.merge_cells("A2:H2")
    ws["A2"] = f"Sinh viên: {student_name}  |  Tuần: {start_date.strftime('%d/%m/%Y')} - {end_date.strftime('%d/%m/%Y')}"
    ws["A2"].font = sub_font
    ws["A2"].alignment = center_wrap
    ws.row_dimensions[2].height = 20

    # Row 3: Chú thích màu sắc phân loại lịch
    ws["A3"] = "Chú thích màu:"
    ws["A3"].font = time_font
    ws["A3"].alignment = center_wrap
    legend_cols = [("Lịch học", "class"), ("Học thêm", "extra_class"), ("Làm thêm", "work"), ("Cá nhân", "personal")]
    for idx, (label, typ_key) in enumerate(legend_cols, start=2):
        cell = ws.cell(row=3, column=idx, value=label)
        fill, font = type_styles[typ_key]
        cell.fill = fill
        cell.font = font
        cell.alignment = center_wrap
        cell.border = grid_border
    ws.row_dimensions[3].height = 22

    # Row 4: Header thứ 2 -> Chủ nhật
    days_vi = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
    ws.cell(row=4, column=1, value="Giờ")
    for day_idx in range(7):
        d_cur = start_date + timedelta(days=day_idx)
        ws.cell(row=4, column=day_idx + 2, value=f"{days_vi[day_idx]}\n({d_cur.strftime('%d/%m')})")
    for col_idx in range(1, 9):
        c = ws.cell(row=4, column=col_idx)
        c.font = header_font
        c.fill = header_fill
        c.alignment = center_wrap
        c.border = grid_border
    ws.row_dimensions[4].height = 32

    # Xác định khung giờ động (mặc định 06:00 - 22:00)
    min_hour, max_hour = 6, 22
    for r in rows:
        sh = r["start_time"].hour
        eh = r["end_time"].hour + (1 if r["end_time"].minute > 0 else 0)
        if sh < min_hour:
            min_hour = max(0, sh)
        if eh > max_hour:
            max_hour = min(24, eh)

    # Xây ma trận ô (giờ x 7 ngày)
    start_grid_row = 5
    cell_sigs = {}
    for h_idx, h in enumerate(range(min_hour, max_hour)):
        excel_row = start_grid_row + h_idx
        time_cell = ws.cell(row=excel_row, column=1, value=f"{h:02d}:00 - {h+1:02d}:00")
        time_cell.font = time_font
        time_cell.fill = time_fill
        time_cell.alignment = center_wrap
        time_cell.border = grid_border

        max_lines = 1
        for day_idx in range(7):
            col_idx = day_idx + 2
            d_cur = start_date + timedelta(days=day_idx)
            slot_start = datetime.combine(d_cur, time(h, 0))
            slot_end = slot_start + timedelta(hours=1)
            hits = [r for r in rows if r["start_time"] < slot_end and r["end_time"] > slot_start]

            cell = ws.cell(row=excel_row, column=col_idx)
            cell.border = grid_border
            cell.alignment = center_wrap

            if hits:
                parts = []
                for ev in hits:
                    t_range = f"{ev['start_time'].strftime('%H:%M')} - {ev['end_time'].strftime('%H:%M')}"
                    line = f"{ev['title']}\n({t_range})"
                    if ev["location"]:
                        line += f"\n{ev['location']}"
                    parts.append(line)
                txt = "\n---\n".join(parts)
                cell.value = txt
                max_lines = max(max_lines, txt.count("\n") + 1)
                main_type = hits[0]["schedule_type"]
                fill, font = type_styles.get(main_type, type_styles["class"])
                cell.fill = fill
                cell.font = font
                cell_sigs[(day_idx, h_idx)] = tuple(ev["schedule_id"] for ev in hits) if len(hits) == 1 else None
            else:
                cell_sigs[(day_idx, h_idx)] = None

        ws.row_dimensions[excel_row].height = max(26, min(90, max_lines * 15))

    # Gộp ô theo chiều dọc cho các lịch đơn kéo dài nhiều giờ liên tiếp
    num_hours = max_hour - min_hour
    for day_idx in range(7):
        col_idx = day_idx + 2
        h_idx = 0
        while h_idx < num_hours:
            sig = cell_sigs.get((day_idx, h_idx))
            if sig is not None:
                run_end = h_idx
                while run_end + 1 < num_hours and cell_sigs.get((day_idx, run_end + 1)) == sig:
                    run_end += 1
                if run_end > h_idx:
                    r1 = start_grid_row + h_idx
                    r2 = start_grid_row + run_end
                    ws.merge_cells(start_row=r1, start_column=col_idx, end_row=r2, end_column=col_idx)
                h_idx = run_end + 1
            else:
                h_idx += 1

    ws.column_dimensions["A"].width = 16
    for col_letter in ["B", "C", "D", "E", "F", "G", "H"]:
        ws.column_dimensions[col_letter].width = 22
    ws.freeze_panes = "B5"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"ThoiKhoaBieu_{start_date.strftime('%Y%m%d')}.xlsx"
    return send_file(buf, mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                     as_attachment=True, download_name=filename)


@app.get("/api/timetable/export/pdf")
def api_timetable_export_pdf():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    week_str = request.args.get("week_start")
    if week_str:
        try:
            d = datetime.strptime(week_str, "%Y-%m-%d").date()
        except ValueError:
            d = date.today()
    else:
        d = date.today()

    start_date, end_date = get_week_range_for_date(d)
    start_dt = datetime.combine(start_date, time(0, 0))
    end_dt = datetime.combine(end_date + timedelta(days=1), time(0, 0))

    rows = db.session.execute(text("""
        SELECT * FROM schedules
        WHERE user_id=:uid AND schedule_type IN ('class', 'extra_class')
          AND start_time >= :start_dt AND start_time < :end_dt
        ORDER BY start_time ASC
    """), {"uid": uid, "start_dt": start_dt, "end_dt": end_dt}).mappings().all()

    user = db.session.execute(text("SELECT full_name FROM users WHERE user_id=:uid"), {"uid": uid}).mappings().first()
    student_name = user["full_name"] if user else "Sinh viên"

    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.lib import colors

    font_path = "C:/Windows/Fonts/arial.ttf"
    font_bold_path = "C:/Windows/Fonts/arialbd.ttf"
    if os.path.exists(font_path):
        pdfmetrics.registerFont(TTFont("Arial", font_path))
    if os.path.exists(font_bold_path):
        pdfmetrics.registerFont(TTFont("Arial-Bold", font_bold_path))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), rightMargin=24, leftMargin=24, topMargin=24, bottomMargin=24)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle("DocTitle", parent=styles["Heading1"], fontName="Arial-Bold", fontSize=16, leading=20, alignment=1, textColor=colors.HexColor("#1E3A8A"))
    sub_style = ParagraphStyle("DocSub", parent=styles["Normal"], fontName="Arial", fontSize=11, leading=14, alignment=1, textColor=colors.HexColor("#475569"))
    cell_style = ParagraphStyle("DocCell", fontName="Arial", fontSize=9.5, leading=12, textColor=colors.HexColor("#0F172A"))
    header_style = ParagraphStyle("DocHCell", fontName="Arial-Bold", fontSize=10, leading=13, textColor=colors.white, alignment=1)

    elements = [
        Paragraph(f"THỜI KHÓA BIỂU SINH VIÊN - {student_name.upper()}", title_style),
        Spacer(1, 4),
        Paragraph(f"Tuần từ ngày {start_date.strftime('%d/%m/%Y')} đến ngày {end_date.strftime('%d/%m/%Y')}", sub_style),
        Spacer(1, 16)
    ]

    days_vi = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
    headers = [Paragraph("STT", header_style), Paragraph("Thứ", header_style), Paragraph("Ngày", header_style),
               Paragraph("Thời gian", header_style), Paragraph("Tên môn học / Hoạt động", header_style),
               Paragraph("Phòng học", header_style), Paragraph("Ghi chú", header_style)]

    table_data = [headers]
    if not rows:
        no_data = Paragraph("Không có lịch học nào trong tuần này.", cell_style)
        table_data.append([no_data, "", "", "", "", "", ""])
    else:
        for idx, r in enumerate(rows, start=1):
            st = r["start_time"]
            et = r["end_time"]
            d_idx = st.weekday()
            day_name = days_vi[d_idx]
            d_str = st.strftime("%d/%m/%Y")
            time_str = f"{st.strftime('%H:%M')} - {et.strftime('%H:%M')}"
            title = r["title"] or ""
            loc = r["location"] or "-"
            note = r["note"] or ""

            table_data.append([
                Paragraph(str(idx), cell_style),
                Paragraph(day_name, cell_style),
                Paragraph(d_str, cell_style),
                Paragraph(time_str, cell_style),
                Paragraph(title, cell_style),
                Paragraph(loc, cell_style),
                Paragraph(note, cell_style),
            ])

    t = Table(table_data, colWidths=[35, 65, 80, 100, 220, 120, 170])
    table_style_commands = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2563EB")),
        ("ALIGN", (0, 0), (-1, 0), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]
    if not rows:
        table_style_commands.append(("SPAN", (0, 1), (-1, 1)))
        table_style_commands.append(("ALIGN", (0, 1), (-1, 1), "CENTER"))
    else:
        for r_i in range(1, len(table_data)):
            bg = colors.HexColor("#F8FAFC") if r_i % 2 == 0 else colors.white
            table_style_commands.append(("BACKGROUND", (0, r_i), (-1, r_i), bg))

    t.setStyle(TableStyle(table_style_commands))
    elements.append(t)

    doc.build(elements)
    buf.seek(0)
    filename = f"ThoiKhoaBieu_{start_date.strftime('%Y%m%d')}.pdf"
    return send_file(buf, mimetype="application/pdf", as_attachment=True, download_name=filename)



# -------------------------
# API yêu cầu làm thêm: ánh xạ sang các cột DB cũ
# -------------------------
@app.get("/api/job-requirements")
def api_requirements_get():
    auth = login_required_api()
    if auth:
        return auth
    row = db.session.execute(text("""
        SELECT weekly_hours, shifts_per_week, hours_per_shift, available_days, preferred_time
        FROM job_requirements WHERE user_id=:uid ORDER BY requirement_id DESC LIMIT 1
    """), {"uid": current_user_id()}).mappings().first()
    if not row:
        return api_ok(None)
    days = [x.strip() for x in (row["available_days"] or "").split(",") if x.strip()]
    times = [x.strip() for x in (row["preferred_time"] or "").split(",") if x.strip()]
    return api_ok({"weekly_hours": int(row["weekly_hours"]), "shifts_per_week": int(row["shifts_per_week"]),
                   "hours_per_shift": float(row["hours_per_shift"]), "available_days": days, "preferred_time": times})


@app.put("/api/job-requirements")
def api_requirements_save():
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    try:
        weekly_hours = int(data.get("weekly_hours", 0))
        shifts_per_week = int(data.get("shifts_per_week", 0))
        hours_per_shift = float(data.get("hours_per_shift", 0))
        days = data.get("available_days") or []
        periods = data.get("preferred_time") or []
        if not (1 <= weekly_hours <= 80 and 1 <= shifts_per_week <= 14 and 0.5 <= hours_per_shift <= 12):
            return api_error("Số giờ, số ca hoặc thời lượng mỗi ca không hợp lệ.")
        if not days or any(d not in DAYS_VI for d in days):
            return api_error("Hãy chọn ngày có thể làm hợp lệ.")
        if not periods or any(p not in TIME_RANGES for p in periods):
            return api_error("Hãy chọn khung giờ ưu tiên hợp lệ.")
    except (TypeError, ValueError):
        return api_error("Thông tin yêu cầu làm thêm không hợp lệ.")
    uid = current_user_id()
    existing = db.session.execute(text("SELECT requirement_id FROM job_requirements WHERE user_id=:uid ORDER BY requirement_id DESC LIMIT 1"), {"uid": uid}).first()
    params = {"uid": uid, "weekly_hours": weekly_hours, "shifts": shifts_per_week, "duration": hours_per_shift,
              "days": ",".join(days), "periods": ",".join(periods)}
    if existing:
        db.session.execute(text("""
            UPDATE job_requirements SET weekly_hours=:weekly_hours, shifts_per_week=:shifts,
            hours_per_shift=:duration, available_days=:days, preferred_time=:periods
            WHERE requirement_id=:rid AND user_id=:uid
        """), {**params, "rid": existing.requirement_id})
    else:
        db.session.execute(text("""
            INSERT INTO job_requirements (user_id,weekly_hours,shifts_per_week,hours_per_shift,available_days,preferred_time)
            VALUES (:uid,:weekly_hours,:shifts,:duration,:days,:periods)
        """), params)
    db.session.commit()
    return api_ok({"weekly_hours": weekly_hours, "shifts_per_week": shifts_per_week, "hours_per_shift": hours_per_shift,
                   "available_days": days, "preferred_time": periods})


# -------------------------
# API gợi ý ca làm: ngày cụ thể, không dùng status workflow
# -------------------------
@app.post("/api/suggestions/generate")
def api_suggestions_generate():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    req = db.session.execute(text("""
        SELECT requirement_id,weekly_hours,shifts_per_week,hours_per_shift,available_days,preferred_time
        FROM job_requirements WHERE user_id=:uid ORDER BY requirement_id DESC LIMIT 1
    """), {"uid": uid}).mappings().first()
    if not req:
        return api_error("Bạn chưa thiết lập yêu cầu làm thêm.", 400)
    weekly_hours = float(req["weekly_hours"])
    shift_count = int(req["shifts_per_week"])
    shift_hours = float(req["hours_per_shift"])
    target = min(shift_count, int(weekly_hours // shift_hours))
    if target <= 0:
        return api_error("Tổng giờ làm mỗi tuần chưa đủ cho một ca làm.")
    days = {x.strip() for x in (req["available_days"] or "").split(",") if x.strip()}
    periods = [TIME_RANGES[x.strip()] for x in (req["preferred_time"] or "").split(",") if x.strip() in TIME_RANGES]
    if not days or not periods:
        return api_error("Yêu cầu làm thêm chưa đầy đủ.")
    today = date.today()
    horizon_end = today + timedelta(days=7)
    start_dt = datetime.combine(today, time.min)
    end_dt = datetime.combine(horizon_end, time.min)
    busy_rows = db.session.execute(text("""
        SELECT start_time,end_time FROM schedules
        WHERE user_id=:uid AND start_time < :end_dt AND end_time > :start_dt
    """), {"uid": uid, "start_dt": start_dt, "end_dt": end_dt}).all()
    busy = [(r.start_time, r.end_time) for r in busy_rows]
    now = datetime.now()
    candidates = []
    for offset in range(7):
        day = today + timedelta(days=offset)
        if DAYS_VI[day.weekday()] not in days:
            continue
        for h1, h2 in periods:
            cursor = datetime.combine(day, time(h1, 0))
            finish = datetime.combine(day, time(h2, 0))
            while cursor + timedelta(hours=shift_hours) <= finish:
                end = cursor + timedelta(hours=shift_hours)
                overlap = any(cursor < busy_end and end > busy_start for busy_start, busy_end in busy)
                if cursor > now and not overlap:
                    candidates.append((cursor, end))
                cursor += timedelta(minutes=30)
    candidates.sort(key=lambda x: x[0])
    chosen, chosen_dates = [], set()
    for start, end in candidates:
        if len(chosen) >= target:
            break
        if start.date() not in chosen_dates:
            chosen.append((start, end))
            chosen_dates.add(start.date())
    for start, end in candidates:
        if len(chosen) >= target:
            break
        if not any(start < e and end > s for s, e in chosen):
            chosen.append((start, end))
    # Gợi ý mới thay thế gợi ý cũ của chính người dùng; cột status cũ vẫn giữ mặc định pending.
    db.session.execute(text("DELETE FROM work_suggestions WHERE user_id=:uid"), {"uid": uid})
    for start, end in chosen:
        db.session.execute(text("""
            INSERT INTO work_suggestions (user_id,requirement_id,start_time,end_time,score)
            VALUES (:uid,:rid,:start,:end,:score)
        """), {"uid": uid, "rid": req["requirement_id"], "start": start, "end": end, "score": 100.0})
    db.session.commit()
    return api_ok({"count": len(chosen)})


@app.get("/api/suggestions")
def api_suggestions_list():
    auth = login_required_api()
    if auth:
        return auth
    params = {"uid": current_user_id()}
    sql = "SELECT * FROM work_suggestions WHERE user_id=:uid"
    selected_date = (request.args.get("date") or "").strip()
    if selected_date:
        try:
            params["d"] = parse_date(selected_date)
        except ValueError:
            return api_error("Ngày lọc không hợp lệ.")
        sql += " AND DATE(start_time)=:d"
    sql += " ORDER BY start_time"
    rows = db.session.execute(text(sql), params).mappings().all()
    return api_ok([suggestion_dict(r) for r in rows])


@app.get("/api/suggestions/<int:suggestion_id>")
def api_suggestion_detail(suggestion_id):
    auth = login_required_api()
    if auth:
        return auth
    row = db.session.execute(text("""
        SELECT * FROM work_suggestions WHERE suggestion_id=:sid AND user_id=:uid
    """), {"sid": suggestion_id, "uid": current_user_id()}).mappings().first()
    if not row:
        return api_error("Không tìm thấy ca gợi ý.", 404)
    item = suggestion_dict(row)
    # Tìm khoảng trống chứa ca gợi ý trong giờ hoạt động 06:00-22:00.
    day = row["start_time"].date()
    day_start, day_end = datetime.combine(day, time(6)), datetime.combine(day, time(22))
    busy_rows = db.session.execute(text("""
        SELECT start_time,end_time FROM schedules WHERE user_id=:uid
        AND start_time < :day_end AND end_time > :day_start ORDER BY start_time
    """), {"uid": current_user_id(), "day_start": day_start, "day_end": day_end}).all()
    free_start, free_end = day_start, day_end
    for busy in busy_rows:
        if busy.end_time <= row["start_time"]:
            free_start = max(free_start, busy.end_time)
        elif busy.start_time >= row["end_time"]:
            free_end = min(free_end, busy.start_time)
    item["free_start_time"] = free_start.strftime("%H:%M")
    item["free_end_time"] = free_end.strftime("%H:%M")
    return api_ok(item)


@app.post("/api/suggestions/<int:suggestion_id>/add-to-schedule")
def api_suggestion_add_to_schedule(suggestion_id):
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    sug = db.session.execute(text("""
        SELECT * FROM work_suggestions WHERE suggestion_id=:sid AND user_id=:uid
    """), {"sid": suggestion_id, "uid": uid}).mappings().first()
    if not sug:
        return api_error("Không tìm thấy ca làm gợi ý.", 404)

    st = sug["start_time"]
    et = sug["end_time"]
    req_data = request.get_json(silent=True) or {}

    if not req_data.get("force"):
        conflict = find_schedule_conflict(uid, st, et)
        if conflict:
            return api_error(format_conflict_message(conflict), 409)

    try:
        db.session.execute(text("""
            INSERT INTO schedules (user_id, title, schedule_type, start_time, end_time, location, note)
            VALUES (:uid, :title, 'work', :st, :et, :loc, :note)
        """), {
            "uid": uid,
            "title": "Ca làm thêm",
            "st": st,
            "et": et,
            "loc": "Nơi làm việc",
            "note": f"Thêm từ ca gợi ý #{suggestion_id}"
        })
        db.session.commit()
        return api_ok({"message": "Đã thêm ca làm vào lịch trình thành công!"}, 201)
    except Exception:
        db.session.rollback()
        app.logger.exception("Add suggestion to schedule error")
        return api_error("Không thể lưu vào lịch trình.", 500)



# -------------------------
# API hồ sơ
# -------------------------
@app.get("/api/profile")
def api_profile_get():
    auth = login_required_api()
    if auth:
        return auth
    uid = current_user_id()
    row = db.session.execute(text("SELECT user_id,full_name,email,created_at FROM users WHERE user_id=:uid"), {"uid": uid}).mappings().first()
    if not row:
        return api_error("Không tìm thấy tài khoản.", 404)
    stat_total = db.session.execute(text("SELECT COUNT(*) FROM schedules WHERE user_id=:uid"), {"uid": uid}).scalar() or 0
    created_str = row["created_at"].strftime("%d/%m/%Y") if row.get("created_at") else ""
    return api_ok({
        "id": row["user_id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "created_at": created_str,
        "total_schedules": int(stat_total)
    })


@app.put("/api/profile")
def api_profile_update():
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    if not full_name or not email or len(full_name) > 100 or len(email) > 100:
        return api_error("Họ tên và email không hợp lệ.")
    exists = db.session.execute(text("SELECT user_id FROM users WHERE email=:email AND user_id<>:uid"),
                                {"email": email, "uid": current_user_id()}).first()
    if exists:
        return api_error("Email đã được tài khoản khác sử dụng.", 409)
    db.session.execute(text("UPDATE users SET full_name=:name,email=:email WHERE user_id=:uid"),
                       {"name": full_name, "email": email, "uid": current_user_id()})
    db.session.commit()
    session["full_name"] = full_name
    return api_ok({"full_name": full_name, "email": email})


@app.put("/api/profile/password")
def api_profile_password():
    auth = login_required_api()
    if auth:
        return auth
    data = request.get_json(silent=True) or {}
    current = data.get("current_password") or ""
    new = data.get("new_password") or ""
    if len(new) < 6:
        return api_error("Mật khẩu mới phải có ít nhất 6 ký tự.")
    row = db.session.execute(text("SELECT password_hash FROM users WHERE user_id=:uid"), {"uid": current_user_id()}).mappings().first()
    if not row or not check_password_hash(row["password_hash"], current):
        return api_error("Mật khẩu hiện tại không chính xác.", 400)
    db.session.execute(text("UPDATE users SET password_hash=:ph WHERE user_id=:uid"),
                       {"ph": generate_password_hash(new), "uid": current_user_id()})
    db.session.commit()
    return api_ok(None)


@app.get("/kiem-tra-db")
def check_db():
    try:
        db.session.execute(text("SELECT 1"))
        return "Kết nối Flask với MySQL thành công!"
    except Exception as exc:
        return f"Lỗi kết nối: {exc}", 500


@app.errorhandler(413)
def file_too_large(_):
    if request.path.startswith("/api/"):
        return api_error("File tải lên vượt quá 5 MB.", 413)
    return "File tải lên vượt quá 5 MB.", 413


if __name__ == "__main__":
    app.run(debug=True)
