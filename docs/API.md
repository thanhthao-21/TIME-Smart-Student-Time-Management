# API Backend Flask – lịch trình theo ngày cụ thể

Tất cả API trả JSON UTF-8. Thành công: `{"data": ...}`. Lỗi: `{"message": "...", "errors": [...]}`. Xác thực dùng session cookie Flask; dữ liệu luôn lọc theo `user_id` trong session.

## Tài khoản
- `POST /api/auth/register`: `{full_name,email,password}`
- `POST /api/auth/login`: `{email,password}`
- `POST /api/auth/logout`

## Dashboard
- `GET /api/dashboard`: lịch trình hôm nay, lịch tiếp theo, thời gian trống, số gợi ý.

## Lịch trình
- `GET /api/schedules?q=&category=&date=`
- `POST /api/schedules`: `{title,category,date,start_time,end_time,location,note}`
- `PUT /api/schedules/<id>`: cùng cấu trúc POST
- `DELETE /api/schedules/<id>`

`date` có dạng `YYYY-MM-DD`; `start_time`, `end_time` có dạng `HH:MM`. Cột database lưu DATETIME.

## Thời khóa biểu
- `GET /api/timetable`
- `POST /api/timetable/validate` (multipart field `file`)
- `POST /api/timetable/import` (multipart field `file`)
- `PUT /api/timetable/<id>`
- `DELETE /api/timetable/<id>`

CSV tối thiểu có `title,start_time,end_time`, trong đó datetime có dạng `YYYY-MM-DD HH:MM`. Có thể thêm `schedule_type,location,note`; nếu không có `schedule_type`, mặc định là `class`. Nhập CSV thêm các dòng vào bảng `schedules`, không xóa lịch cũ.

## Yêu cầu làm thêm
- `GET /api/job-requirements`
- `PUT /api/job-requirements`: `{weekly_hours,shifts_per_week,hours_per_shift,available_days,preferred_time}`
- `available_days`: mảng tên thứ tiếng Việt, ví dụ `['Thứ 2','Thứ 4']`.
- `preferred_time`: mảng gồm `Sáng`, `Chiều`, `Tối`.

## Gợi ý ca làm
- `POST /api/suggestions/generate`
- `GET /api/suggestions?date=YYYY-MM-DD`
- `GET /api/suggestions/<id>`

Thuật toán tìm các ca trong 7 ngày tiếp theo, theo ngày và buổi ưu tiên; loại các khoảng trùng lịch đã lưu. Mỗi gợi ý có ngày, giờ bắt đầu/kết thúc, thời lượng và điểm phù hợp. Chỉ xem và tham khảo, không có API chấp nhận/từ chối.

## Hồ sơ
- `GET /api/profile`
- `PUT /api/profile`: `{full_name,email}`
- `PUT /api/profile/password`: `{current_password,new_password}`

## Ánh xạ sang database hiện tại
| API | MySQL |
|---|---|
| `users` | `user_id`, `full_name`, `email`, `password_hash` |
| `schedules` | `schedule_id`, `schedule_type`, `start_time`, `end_time`, `location`, `note` |
| `job-requirements` | `weekly_hours`, `shifts_per_week`, `hours_per_shift`, `available_days`, `preferred_time` |
| `suggestions` | `suggestion_id`, `requirement_id`, `start_time`, `end_time`, `score`, `status` (mặc định DB) |
