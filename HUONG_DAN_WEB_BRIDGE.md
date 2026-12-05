# Sitecam V7.16 – Đồng bộ ghi chú hai chiều Flutter – Web (thử nghiệm)

## Cập nhật riêng hai repository
- Repository Flutter `Sitecameflutter`: tải toàn bộ ZIP Flutter V7.16 lên thư mục gốc như trước. Không sửa build.yml. Nâng cấp tất cả APK thử nghiệm trong công trình trước khi bật chỉnh sửa trên Web: các APK cũ vẫn có cơ chế tự dọn lịch sử.
- Repository Sitecam Web đang liên kết Vercel: ZIP Web Bridge RIÊNG chứa `index.html`, `service-worker.js`, `flutter_bridge_core.js`, `flutter_bridge.js`, `flutter_bridge.css`. Chép 5 file này vào thư mục gốc repository Web. Không chép vào repository Flutter. Các tài nguyên khác của Web phải giữ nguyên. Nếu Web đã chỉnh sửa sau V6.9.2/V7.14, KHÔNG ghi đè index.html/service-worker.js; chỉ đổi đường dẫn cache của 3 tài nguyên bridge sang `?v=716` (và tên cache), cập nhật 3 file bridge. Các test và tài liệu không cần upload.
- Sau deploy mở lại Web, tải lại mạnh Ctrl+Shift+R nếu còn thấy bản cũ. Không xóa IndexedDB. Không cần tạo thư mục hoặc quyền công khai mới.

## Thử trên một công trình mẫu
1. Từ Flutter V7.16 đăng nhập Google, dùng thư mục Drive riêng cho thử nghiệm, nhập bản vẽ, tạo ghim, ghi chú và chụp ảnh. Đồng bộ toàn công trình và kiểm tra không có lỗi.
2. Trong Google Drive của Flutter, bấm Sao chép link để xem trên máy tính. Trên Web V7.16 mở Google Drive → Dữ liệu Flutter, dán link, Kết nối & tải. Tài khoản cần có quyền đọc; muốn sửa phải có quyền tạo file trong thư mục Flutter con.
3. Mặc định chỉ đọc. Bật `Cho phép sửa ghi chú Flutter (thử nghiệm)` cho phiên làm việc này; chọn bản vẽ và ghim; bấm `Sửa ghi chú / trạng thái`. Nhập mô tả, nhà thầu, số lần lặp 1–30, số ngày 1–365, mức A/B/C/D, đã cải thiện. Bấm Lưu lên Drive. Ngày hạn được tính theo ngày phát hiện gốc nếu thay đổi số ngày; không thay ngày phát hiện. Tự cập nhật 30 giây tạm dừng trong lúc nhập. Không dịch nội dung.
4. Trên điện thoại bấm Đồng bộ bản vẽ hoặc toàn công trình, kiểm tra nội dung và ảnh. Tự đồng bộ nếu bật chỉ hoạt động trong điều kiện camera rảnh/màn hình phù hợp, không phải push realtime. Sau đó sửa một ghi chú khác từ điện thoại và đồng bộ; Web sẽ đọc lại.
5. Thử 2 máy: chụp thêm ảnh trên điện thoại khi đang mở form Web; đồng bộ ảnh; lưu ghi chú Web; sau khi đồng bộ cả hai thay đổi phải còn nguyên. Thử cùng sửa 1 ghim: Web phải báo xung đột nếu bản mới đã hiện trước khi ghi. Sao chép bản nháp nếu cần đóng form để làm mới.

## Quy tắc bảo vệ và giới hạn
- Chỉ ghi các trường ghi chú/trạng thái của ghim hiện có, không sửa tọa độ, ID, bản vẽ, ảnh hoặc dữ liệu Web cũ. Không thêm/xóa ghim, không upload ảnh từ Web Bridge, không nhập SC_live của Web cũ.
- Dùng giao thức `sitecam-flutter-sync-1`, thư mục `SITECAM_FLUTTER_V75`. Kiểm tra phiên bản mới nhất và SHA-256, tái sử dụng toàn bộ file ảnh/PDF, chỉ POST bản kê JSON mới. Không PATCH, không xóa file, không mở quyền công khai. Nếu phiên bản mới nhất thay đổi trong lúc kiểm tra, yêu cầu thử lại. Nếu hai thiết bị ghi đúng lúc, có thể tạo hai nhánh hợp lệ: Flutter có thể gộp nếu sửa các ghim khác nhau; nếu cùng ghim thì báo lỗi, cần xử lý thủ công, chưa có giao diện hòa giải. Web không hiển thị bản vẽ bị xung đột. Không hứa khóa giao dịch nguyên tử trên Drive.
- Nếu upload trả lỗi/mất kết nối, giữ form và kiểm tra lại trước khi gửi. Nếu bản kê đã hiện và ghim giống nội dung dự định lưu, không tạo bản trùng. Nếu upload đã được xác minh nhưng danh sách Drive chưa cập nhật, thông báo chưa xác nhận là bản mới nhất; không tự gửi lại.
- V7.16 Flutter tạm dừng tự xóa lịch sử 3 bản để giữ tổ tiên khi thử đồng bộ hai chiều. Có cảnh báo khi 80 bản kê/mục; Bridge giới hạn 100 bản kê/mục, không dùng cho công trình thật nhiều lượt chỉnh sửa cho đến khi có dọn lịch sử an toàn. Không xóa lịch sử thủ công. Không dùng lẫn APK cũ có tự dọn lịch sử trong thử nghiệm này.
- Web chỉ đọc PDF/ảnh và báo cáo tiếng Việt cơ bản như V7.14; DXF chỉ tải file gốc. Giới hạn báo cáo 100 ảnh / 80 MiB / 500 ghim. Không thay đổi cơ chế camera, báo cáo native hay cơ sở dữ liệu cục bộ Flutter.
- Chưa chạy kết nối Drive/Vercel thật, chưa build APK hoặc kiểm thử UI trên trình duyệt. Kiểm thử trên công trình mẫu trước.

## Kiểm thử
Node 22+: `node test_bridge.cjs` và `node test_bridge_write.cjs`. Các test dùng Drive mô phỏng; kiểm tra luồng POST tạo bản kê, bảo toàn ảnh, đổi ghim độc lập, xung đột, thiếu file, thay đổi giữa hai lần kiểm tra, mất phản hồi HTTP, quyền bị từ chối. Flutter có thêm test `test/sync_merge_test.dart` (chạy `flutter test` khi có SDK).
