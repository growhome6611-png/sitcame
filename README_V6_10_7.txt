SITECAM WEB V6.10.7
Phát triển từ V6.10.6 — gói triển khai Vercel/GitHub tinh gọn.

1. Đồng bộ thủ công: bấm một trong hai biểu tượng đồng bộ để mở trung tâm trạng thái.
   - Số ghim, số ảnh ghi nhận trên máy, số thay đổi chờ cập nhật (ước tính từ lần đồng bộ xác nhận), thời gian đồng bộ gần nhất, trạng thái kết nối và quyền ghi Drive.
   - Bấm Đọc số lỗi trên Drive để đọc và kiểm tra tệp tổng hợp khi cần. Số trên Drive có thể chưa xác định cho đến khi đọc tệp. Không tự tải toàn bộ tệp khi mở trang.
   - Kiểm tra quyền ghi, tự thử lại tối đa 2 lần các yêu cầu đọc bị lỗi mạng hoặc lỗi máy chủ tạm thời; không tự lặp yêu cầu ghi để tránh tạo bản trùng.
   - Giữ tệp tổng hợp duy nhất, cơ chế so sánh phiên bản và cảnh báo xung đột. Không đồng bộ nền.
2. Sao lưu cục bộ (IndexedDB): trước khi người dùng bấm Đồng bộ ngay, tạo bản sao dữ liệu công trình trên thiết bị. Nếu thất bại hoặc thiếu dữ liệu, yêu cầu xác nhận trước khi tiếp tục. Bản đầy đủ trước đó được giữ nếu bản mới thiếu tệp. Mỗi công trình giữ bản gần nhất, có thể chọn bản sao lưu đã tạo trên máy.
   - Phục hồi tạo công trình riêng với ID bản vẽ/ghim mới, không ghi đè và không gắn link Drive. Kiểm tra công trình phục hồi trước khi sử dụng tiếp.
   - Bản sao lưu cục bộ không phải bản sao ngoài thiết bị; xóa dữ liệu website có thể làm mất cả bản gốc và bản sao. Không thay đổi cấu trúc tệp tổng hợp Drive.
3. Công cụ tuần tra: mở mục Công cụ tuần tra bên dưới thanh bản vẽ. Chọn Tuần tra nhanh, bật ghi nhớ loại lỗi, tên thầu phụ, mức độ và hạn sửa. Thông tin tự điền cho ghim mới và được cập nhật khi lưu ghi chú. Có thể tắt bất kỳ lúc nào.
4. Thư viện lỗi mẫu Trung–Việt: trong ghi chú, chọn phân loại rồi chọn lỗi mẫu. Lưu mẫu để thêm mô tả tùy chỉnh trên thiết bị. Thư viện tùy chỉnh chưa đồng bộ giữa các tài khoản/thiết bị.
5. Lọc ghim trực tiếp: loại lỗi, trạng thái (tất cả/chưa sửa/đã sửa/quá hạn) và thầu phụ. Có nút bỏ lọc. Chỉ lọc bản vẽ đang mở, không xóa dữ liệu. Bộ lọc xuất báo cáo giữ nguyên.
6. Danh sách lỗi chưa sửa/quá hạn của toàn công trình: bấm vào mục để mở đúng bản vẽ, trang và ghim; cần bản vẽ có sẵn trên thiết bị.
7. Báo cáo tổng hợp: sửa chỉ số phân nhóm Excel 10 nhà thầu/trang; biểu đồ Excel đổi sang cột ngang, giữ bảng dữ liệu để tính toán. PDF giữ bố cục cột ngang không bảng, tăng cỡ chữ mục tiêu tên nhà thầu 50px và tổng số 56px.
8. Giữ camera V6.10.6, vuốt mở bản vẽ, màu ghim đỏ/cam, bộ lọc báo cáo và cấu hình OAuth. Cập nhật cache PWA.
9. Gói triển khai: toàn bộ ghi chú phiên bản cũ hợp nhất vào CHANGELOG.txt; không kèm tệp kiểm thử và bản mã nguồn .bak. README_DEPLOY.txt giữ riêng vì là hướng dẫn triển khai chung.

KIỂM THỬ: Node đồng bộ giả lập, khôi phục đồng bộ và tải từng phần; Chromium camera, vuốt, báo cáo, tuần tra, lọc, mẫu lỗi và sao lưu/phục hồi qua IndexedDB mô phỏng. Không kiểm thử trực tiếp Drive thật hay Android/iOS thật; chưa đảm bảo chống ghi đồng thời tuyệt đối. Giữ giới hạn tệp chung 300 MB. Không xóa dữ liệu ứng dụng.

CẬP NHẬT: giải nén ZIP, upload các file và thư mục vào gốc repo đang triển khai trên GitHub, commit. File README_V6_*.txt cũ còn trên repo không tự bị xóa khi ghi đè; có thể xóa chúng (trừ README_V6_10_7.txt) sau khi đã có CHANGELOG.txt. Không xóa file JS, HTML, CSS, API, manifest, service worker hoặc icons.
