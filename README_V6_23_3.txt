SITECAM WEB V6.23.3 — CHINH COT THONG TIN BAO CAO LOI

Theo yêu cầu: giữ nguyên ảnh trước/sau, mô tả lỗi, cột và khổ trang. Chia cột thông tin thành 9 ô thay vì 7: nhà thầu, mức độ, số lần lặp, ngày phát hiện, thời gian sửa (ngày), hạn hoàn thành dd/MM/yyyy, tình trạng xử lý kèm tiến độ thời hạn, ngày xong, kỹ sư. Nhãn và trạng thái theo ngôn ngữ đã chọn của báo cáo. Cùng dữ liệu dùng trong PDF, ảnh báo cáo và Excel. Giữ nguyên ngày phát hiện/ngày xong dd/MM; hạn hoàn thành có năm để tránh nhầm khi qua năm mới.

Hạn: ưu tiên ngày deadline đã lưu, nếu trống thì tính ngày phát hiện (hoặc ngày chụp) + số ngày sửa theo quy tắc của màn hình ghim (mặc định 1 ngày nếu không có dữ liệu thời gian). Nếu thiếu ngày hoặc ngày hạn không hợp lệ thì không suy diễn số ngày quá hạn. Tính theo ngày lịch địa phương trên thiết bị khi xuất. Ngày đến hạn không bị tính là quá hạn. Chưa xử lý/đang xử lý/chờ nghiệm thu đều được tính quá hạn cho đến khi đóng lỗi. Lỗi đã đóng so sánh ngày hoàn thành hợp lệ với hạn, hiển thị đúng hạn hoặc hoàn thành trễ, không tiếp tục đếm tới hôm nay. Nếu thiếu ngày hoàn thành hợp lệ thì ghi chưa rõ ngày xong. Không sửa dữ liệu nguồn.

Cập nhật từ V6.23.2: chỉ cần index.html và service-worker.js ở thư mục gốc; giữ các thư viện PDF đã tách. Nếu khác phiên bản, cập nhật toàn bộ ZIP theo đúng thư mục. Không xóa dữ liệu trình duyệt. Không thay đổi camera, đồng bộ Drive hay cấu trúc dữ liệu. 

Kiểm thử: cú pháp JS inline và service worker, 13 trường hợp ngày/trạng thái và 13 ngôn ngữ báo cáo, vẽ bố cục bằng Canvas thật trên Chromium (kiểm tra hình ảnh cột thông tin), kiểm tra hồi quy xuất PDF lần đầu bằng PDF-lib thật với DOM/canvas giả lập, lỗi tải và thử lại. Chưa kiểm thử toàn bộ ứng dụng/Excel trên thiết bị thực, Vercel, Drive thật hoặc bản in thực tế.
