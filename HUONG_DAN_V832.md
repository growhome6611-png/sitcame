# SITECAM V8.3.2 – Phân loại lỗi, sửa đổi tên, giao diện mặt bằng

## Flutter Android
- Ghi chú ghim: An toàn (đỏ #D9262B), Chất lượng (xanh đậm #174A87), chưa phân loại (xám #64748B). Ghim cũ và ghim mới chưa được chọn loại vẫn là chưa phân loại, không suy đoán loại lỗi. Viền xanh lá thể hiện đã cải thiện, không đổi màu phân loại. Dữ liệu `issueType` đi cùng metadata ghim qua đồng bộ hiện tại, không đổi ID hoặc schema phiên bản.
- Bộ lọc mặt bằng kết hợp tổ đội và loại lỗi. Báo cáo chi tiết thêm loại lỗi và màu mặt bằng; Dashboard và báo cáo tổng hợp vẫn đếm tất cả loại lỗi, chưa tách điểm an toàn/chất lượng, bộ lọc mặt bằng không tự lọc báo cáo.
- Khu vực thi công là nội dung nhập thủ công, lưu trên thiết bị và dùng cho mọi ảnh, không bị thay bằng tên PDF/trang/ghim, không bị xóa khi thoát ghim hoặc đổi công trình. Khi nâng cấp, chỉ xóa nội dung khu vực cũ nếu khớp chính xác chuỗi tự sinh từ ghim hiện tại; nếu không khớp, sửa thủ công một lần. Không sửa ảnh đã chụp.
- Hộp thoại đổi tên/thêm công trình và đổi tên bản vẽ sở hữu controller tới lúc dispose; không giải phóng controller ngay khi pop. Hộp thoại cài đặt dấu chờ hoàn tất reverse transition trước khi dispose. Camera và mặt bằng không co lại khi bàn phím trong dialog mở. Ghi chú có vùng cuộn, nút Hủy/Lưu cố định, không tự bật bàn phím.
- Bố cục theo ảnh Sitecam cũ: nút thư mục mở/thu gọn, hàng link, đọc/mở thư mục, danh sách PDF/DXF, nhập một hoặc toàn bộ, chọn công trình, chọn bản vẽ, thanh icon, phân trang. Nút `...` mở Dashboard, Google Drive, in. Icon thư mục có đồng bộ riêng. Link đã liên kết không tự đổi sang thư mục khác qua ô nhanh; dùng quản lý Drive. Không tự tạo thư mục Drive từ icon đọc thư mục. Giữ chức năng PDF/DXF, pin capture, ảnh nhanh, báo cáo, backup.

## Web
- Cầu nối dữ liệu Flutter hiển thị cùng màu ghim và loại lỗi, lịch sử nhận biết thay đổi loại. Web vẫn sửa ghi chú/trạng thái nhưng chưa cho đổi loại lỗi. Web cũ ngoài màn hình dữ liệu Flutter không đổi.

## Cập nhật an toàn
1. Sao lưu công trình, không xóa dữ liệu ứng dụng. Giải nén gói Flutter vào repository Sitecameflutter, giữ nguyên .git, .github/workflows/build.yml, khóa ký và OAuth hiện có. Gói bao gồm workflow kiểm thử và mẫu build ký tại setup/build-signed.yml. Không tải Web vào Flutter.
2. Summary: Update Sitecam Flutter V8.3.2. Commit, Push origin. Chạy Verify Sitecam V8.3.2 (manual) và workflow APK đang sử dụng. Không gỡ ứng dụng để cài debug khác khóa ký.
3. Web: cập nhật gói Web vào repository Sitecam Web riêng nối Vercel, giữ biến môi trường và cấu hình tùy chỉnh. Không cần Web mới nếu chỉ kiểm thử Android.

## Kiểm thử
- Đã chạy Node: bridge, bridge_write, quality, history, category. Chromium offline với dữ liệu Drive mô phỏng: màu ghim chất lượng, báo cáo, bộ lọc, lịch sử, xem ảnh và không ghi Drive. Java: 18 điều kiện màn trập, patch idempotence. Kotlin/JVM: PhotoIndex, gồm 4000 cập nhật đồng thời và bộ đếm ghim. Python AST, YAML phiên bản.
- Đã thêm widget test Flutter cho đổi tên lặp lại và lưu phân loại lỗi khi bàn phím mở; chưa chạy do môi trường không có Flutter/Dart SDK. Chưa compile APK hoặc Kotlin report/backup với Android SDK. Lỗi màn hình đỏ được xử lý theo nguyên nhân khả dĩ từ lifecycle, chưa có stack trace đầy đủ và chưa xác nhận trên máy thật.
- Test trên công trình thử nghiệm: đổi tên 3 lần rồi đóng/mở; chạm dấu nhập Nhà xưởng, chọn hai PDF khác nhau và chụp từ ghim; xác nhận tên khu vực không đổi và số ảnh khớp ghim; chọn an toàn/chất lượng, mở bàn phím và lưu; đánh dấu cải thiện; thử lọc, đồng bộ 2 máy; thử nhập PDF/DXF từ Drive; xuất PDF.
