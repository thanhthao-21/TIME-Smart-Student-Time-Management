# TIME – Smart Student Time Management

Ứng dụng quản lý và tối ưu hóa thời gian dành cho sinh viên, hỗ trợ theo dõi thời khóa biểu, lịch làm thêm, lịch cá nhân, cảnh báo trùng lịch và gợi ý khoảng thời gian rảnh trực quan.

## 1. Mục tiêu và Chức năng chính
- **Xác thực & Hồ sơ cá nhân:** Đăng ký, đăng nhập, đăng xuất; cập nhật thông tin và đổi mật khẩu.
- **Tổng quan (Dashboard):**
  - Thống kê số lượng lịch học, lịch làm việc & cá nhân, gợi ý ca làm.
  - Lịch tuần trực quan (`06:00 – 22:00`, tự mở rộng nếu có lịch sớm/muộn hơn), hỗ trợ chuyển **Tuần trước**, **Tuần này**, **Hôm nay**, **Tuần sau**.
  - Chế độ xem **Lịch hôm nay** dạng trục thời gian theo giờ chi tiết, tự chia cột khi có lịch trùng giờ.
  - Nút **Gợi ý thời gian rảnh** ngay phía trên lịch tuần: tính toán các khoảng trống thực tế (`>= 30` phút) theo tuần đang xem và hiển thị trực tiếp bằng khung xanh lá nhạt (`HH:MM – HH:MM`), không tự tạo lịch vào cơ sở dữ liệu.
- **Quản lý lịch trình:** Thêm, sửa, xóa lịch theo ngày cụ thể (`class`, `extra_class`, `work`, `personal`).
- **Thời khóa biểu:**
  - Quản lý môn học thủ công, tìm kiếm và lọc theo ngày.
  - Nhập thời khóa biểu từ file CSV kèm kiểm tra lỗi từng dòng trước khi lưu (`docs/sample_timetable.csv`).
  - Xuất thời khóa biểu tuần ra file **Excel (`.xlsx`)** dạng bảng `Giờ × Thứ 2 – Chủ nhật` có phân biệt màu sắc và gộp ô nhiều giờ.
- **Cảnh báo trùng lịch thông minh:** Kiểm tra xung đột thời gian ở cả Frontend và Backend cho thao tác thêm/sửa lịch, nhập CSV và thêm ca gợi ý; hỗ trợ 2 lựa chọn **Quay lại** (chỉnh sửa) hoặc **Vẫn muốn lưu**.
- **Làm thêm (gộp Yêu cầu làm thêm & Gợi ý ca làm):**
  - Thiết lập số giờ/tuần, số ca/tuần, thời lượng ca, ngày làm việc và buổi ưu tiên (Sáng/Chiều/Tối).
  - Đề xuất các ca làm phù hợp trong 7 ngày tới không trùng lịch bận và hỗ trợ **Thêm vào lịch trình**.

## 2. Công nghệ sử dụng
- **Backend:** Python 3.13, Flask, Flask-SQLAlchemy, PyMySQL, python-dotenv, OpenPyXL
- **Database:** MySQL 8 (`student_time_manager`)
- **Frontend:** HTML5, CSS3, JavaScript (ES6+), FontAwesome 6, Google Fonts (Inter)

## 3. Cấu trúc thư mục chính
```text
integrated_project/
├── app.py                   # Flask server, HTML routes & RESTful APIs
├── requirements.txt         # Danh sách thư viện Python
├── .env.example             # File mẫu biến môi trường (không chứa mật khẩu thật)
├── .gitignore               # Loại trừ .venv/, .env, __pycache__/, *.pyc
├── docs/
│   ├── API.md               # Đặc tả API endpoints
│   └── sample_timetable.csv # File CSV mẫu nhập thời khóa biểu
├── templates/
│   ├── base.html            # Layout dùng chung, Sidebar & logo TIME
│   ├── login.html           # Trang Đăng nhập / Đăng ký
│   ├── dashboard.html       # Trang Tổng quan, lịch tuần & trục giờ hôm nay
│   ├── schedules.html       # Quản lý lịch trình cá nhân
│   ├── timetable.html       # Thời khóa biểu, nhập CSV & xuất Excel
│   ├── part_time.html       # Trang Làm thêm (tab Yêu cầu & Gợi ý ca làm)
│   └── profile.html         # Hồ sơ cá nhân & đổi mật khẩu
└── static/
    ├── css/style.css        # Stylesheet chính
    └── js/                  # Các module JavaScript theo từng trang
```

## 4. Cài đặt thư viện
Mở PowerShell tại thư mục `integrated_project`:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 5. Cấu hình Database và `.env`
1. Tạo database MySQL tên `student_time_manager` gồm 4 bảng:
   - `users(user_id, full_name, email, password_hash, created_at)`
   - `schedules(schedule_id, user_id, title, schedule_type, start_time, end_time, location, note)`
   - `job_requirements(requirement_id, user_id, weekly_hours, shifts_per_week, hours_per_shift, available_days, preferred_time, created_at)`
   - `work_suggestions(suggestion_id, user_id, requirement_id, start_time, end_time, score, status, created_at)`
2. Tạo file `.env` từ file mẫu:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Mở `.env` và điền thông tin kết nối MySQL thực tế (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) cùng `SECRET_KEY` bảo mật riêng. Tuyệt đối không đưa `.env` lên GitHub.

## 6. Chạy ứng dụng
```powershell
.\.venv\Scripts\Activate.ps1
python app.py
```
Truy cập trình duyệt tại: `http://127.0.0.1:5000`
