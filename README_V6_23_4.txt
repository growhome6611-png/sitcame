SITECAM WEB V6.23.4 — TĂNG CỠ CHỮ TÌNH TRẠNG XỬ LÝ TRONG BÁO CÁO

Theo yêu cầu: hạn hoàn thành trong PDF/ảnh báo cáo chỉ hiện dd/MM, cùng cỡ chữ với ngày phát hiện. Dữ liệu nguồn và Excel giữ năm. Cột thông tin chia chiều cao theo trọng số, ô tình trạng cao khoảng 2,38 lần trước; thu gọn các ô khác nhưng giữ kích thước cột, khổ trang và ảnh. Tách thành hai vùng độc lập: tình trạng xử lý (màu theo trạng thái), thời hạn (đỏ nếu quá hạn, màu theo kết quả ở các trường hợp khác). Mỗi ngôn ngữ ưu tiên một dòng riêng; tự co chữ hoặc xuống dòng nếu nội dung dài. Không thay đổi cách tính ngày, trạng thái, camera, đồng bộ Drive hay cấu trúc dữ liệu.

Cập nhật từ V6.23.3: thay index.html và service-worker.js tại thư mục gốc. Nếu khác phiên bản, cập nhật toàn bộ ZIP theo đúng thư mục. Đợi Vercel triển khai thành công, đóng rồi mở lại ứng dụng. Không xóa dữ liệu trình duyệt.

Kiểm thử: 13 trường hợp ngày/trạng thái, 13 ngôn ngữ (dữ liệu), vẽ Canvas thật và xem bố cục mẫu Trung–Việt trên Chromium; kiểm tra cú pháp inline và service worker; kiểm thử hồi quy tạo PDF bằng PDF-lib thật với DOM/canvas giả lập, tải lần đầu, in, lỗi tải và thử lại. Chưa kiểm thử trên điện thoại, Vercel, Google Drive hoặc bản in thực tế.
