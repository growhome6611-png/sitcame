# SiteCam V10.3.23 — Nhớ mẫu và xuất báo cáo trước khi đồng bộ

## Vấn đề được xử lý

Cửa sổ báo cáo trước đây đặt lại mẫu và bộ lọc mỗi lần mở, chưa tự điền tên người lập từ hồ sơ đăng ký, và chỉ liệt kê ghim trên máy chủ. Khi dùng chế độ đồng bộ thủ công của V10.3.22, ảnh và ghi chú mới đã được lưu an toàn trong hàng chờ nhưng không thể chọn để xuất báo cáo.

## Cách sử dụng

1. Chụp ảnh và bấm **Lưu ghi chú**. Dữ liệu xuất báo cáo là nội dung đã lưu; nội dung đang gõ chưa lưu không tự được đưa vào báo cáo.
2. Mở **Xuất báo cáo**. Họ tên được lấy từ hồ sơ của tài khoản tại công trình, hồ sơ cấp công ty hoặc tên Google của quản trị viên. Có thể sửa tên riêng cho lần xuất hiện tại.
3. Chọn mẫu, chất lượng, loại lỗi, cách sắp xếp, thống kê, phạm vi, trạng thái và nhà thầu. Các lựa chọn được nhớ trên thiết bị theo tài khoản; bộ lọc nhà thầu được nhớ riêng theo công trình.
4. Chọn tối đa 30 ghim và xuất **PDF A4** hoặc **ảnh báo cáo**. Không cần bấm Đồng bộ trước. Nút **Tải lại dữ liệu trên máy** đọc lại nội dung đã lưu để cập nhật danh sách báo cáo.
5. Cuối ngày, bấm **Đồng bộ** như V10.3.22 để gửi hàng chờ và nhận cập nhật của các thiết bị khác.

Tên được lấy lại từ hồ sơ tài khoản mỗi khi mở báo cáo, không giữ tên sửa tạm của lần xuất trước. Tên của tài khoản khác không được dùng làm mặc định. Các thiết lập được lưu trên trình duyệt/thiết bị đang sử dụng; bản cập nhật này không tạo đồng bộ cài đặt giữa các thiết bị.

## Nội dung báo cáo

- Kết hợp ghim đã lưu trong bộ nhớ/IndexedDB với hàng chờ đúng tài khoản, công trình và bản vẽ.
- Ghép ảnh chụp trước với ghi chú phụ thuộc và các thay đổi tiếp theo; lấy mô tả, nhà thầu, loại lỗi và trạng thái mới nhất trong chuỗi đã lưu.
- Dùng đúng ảnh theo phiên bản gốc đối với ghim đã có trên hệ thống; không ghép ảnh của một phiên bản mới hơn vào ghi chú cũ.
- Ghim đã xóa cục bộ không được xuất. Giữ số ghim theo mặt bằng, kể cả số có hậu tố và vị trí số của ghim đã xóa.
- Dữ liệu xung đột, thiếu chuỗi phụ thuộc hoặc sai phiên bản vẫn được liệt kê kèm lý do cần đối chiếu; không âm thầm thay bằng bản trên máy chủ.
- Báo cáo có ghim chưa đồng bộ ghi **本机数据未同步 / Có dữ liệu trên máy chưa đồng bộ** trên các trang.
- Cả bốn mẫu đều có tên người lập, bao gồm trang mặt bằng, thống kê và mẫu V8. Tên cũng được ghi vào thuộc tính tác giả của PDF.
- Dữ liệu nhập từ SiteCam cũ giữ thông tin nguồn về nhà thầu, ngày phát hiện và hạn khắc phục. Metadata này được lưu cùng ảnh theo đúng phiên bản, để lần sau có thể xuất ngoại tuyến.

## Phạm vi dữ liệu và quyền truy cập

Xuất báo cáo không gửi, xác nhận hoàn tất hoặc xóa thao tác trong hàng chờ. Chế độ đồng bộ thủ công vẫn là mặc định. Quyền truy cập, thu hồi quyền, tài khoản, công trình và bản vẽ được kiểm tra trong suốt quá trình xuất; đổi phạm vi hoặc đóng cửa sổ hủy kết quả đang tạo.

Ảnh/ghi chú mới đã lưu trong hàng chờ có thể xuất ngay cả khi mạng lỗi. Với ghim cũ, nếu máy chưa lưu đủ ảnh hoặc thông tin nguồn, ứng dụng chỉ đọc phần còn thiếu khi có mạng, không gửi hàng chờ. Khi ngoại tuyến, thiếu dữ liệu sẽ có thông báo cụ thể, không xuất một ô ảnh trống như thể báo cáo đã đầy đủ. Việc đọc này có thể bổ sung bộ nhớ đệm dùng lại được; không ghi dữ liệu dự án lên máy chủ.

Phạm vi **Toàn bộ bản vẽ** dùng các trang đã có dữ liệu trên thiết bị, bao gồm trang lớn hơn 30 nếu đã lưu. Cửa sổ hiển thị số trang chưa có dữ liệu để người dùng biết phạm vi thực tế. Giới hạn lựa chọn là 30 ghim/lần, phạm vi danh sách là 200 ghim. Quyền ngoại tuyến và thời hạn dữ liệu đệm tiếp tục tuân theo cơ chế hiện có. Tài khoản cấp công ty vẫn cần xác thực trực tuyến.

**Biên bản SiteWarning chính thức** giữ quy trình xác thực và quyền nghiệm thu hiện có; nếu đang chọn ghim chưa đồng bộ thì dùng PDF/ảnh báo cáo. Bản cập nhật không thay đổi quyền phát hành biên bản chính thức.

## Triển khai và tương thích

- Phiên bản ứng dụng: `10.3.23`.
- Cache tài nguyên thay đổi: `10330`; offline shell: `v102-stage58`.
- Không thay đổi Firebase Rules, tài khoản, mã đăng nhập, project backend hay định dạng hàng chờ.
- Cache ảnh hiện có đọc được các bản ghi cũ; metadata nguồn chỉ là trường tùy chọn, có giới hạn dung lượng và cùng phạm vi phiên bản/tài khoản.
- Cập nhật chương trình qua tải lại trang. Để khởi động hoàn toàn ngoại tuyến với bản mới, dùng chức năng chuẩn bị ngoại tuyến hiện có sau khi cập nhật.

## Kiểm tra

```bash
npm run test:reports
npm run test:sync
CHROMIUM_PATH=/path/to/chromium python test_v10323_report_ui.py
CHROMIUM_PATH=/path/to/chromium python test_v10323_report_render.py
```

Các bài kiểm tra dùng dữ liệu giả trên máy: thiết lập qua tải lại trang; tên người lập đến muộn, đổi tên, đổi tài khoản; hàng chờ ảnh–ghi chú; không có mạng và mạng báo lỗi; giữ nguyên dữ liệu hàng chờ; ảnh cũ và metadata nguồn; ghim xóa; trang 61; đúng phiên bản; thu hồi quyền, hết hạn hoặc đóng cửa sổ trong lúc tạo; bốn mẫu với PDF và ảnh; kích thước giao diện 320/390/1280 px. Kiểm tra hồi quy đồng bộ thủ công và shell tiếp tục chạy cùng bản cập nhật.
