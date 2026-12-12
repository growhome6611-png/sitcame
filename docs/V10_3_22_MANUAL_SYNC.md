# 手动同步 / Đồng bộ thủ công — SiteCam V10.3.22

## 使用方式 / Cách sử dụng

Chế độ **Thủ công** là mặc định. Trong ngày, người dùng chụp ảnh, thêm hoặc sửa ghi chú rồi lưu trên thiết bị. Khi cần gửi công việc — ví dụ cuối ngày — bấm nút **Đồng bộ** ngay dưới hàng chọn công trình và bản vẽ.

Một lượt đồng bộ thực hiện theo thứ tự:

1. Đẩy các cập nhật đang chờ của nhân sự hiện tại trên thiết bị lên hệ thống, kể cả cập nhật ở công trình khác với công trình đang chọn. Máy chủ kiểm tra lại quyền và phiên bản dữ liệu trước khi nhận.
2. Nhận danh sách công trình, danh mục bản vẽ của công trình đang chọn, ghim trên trang đang xem và thông báo. Bản PDF và ảnh gốc không được tải hàng loạt trong bước này.
3. Hiển thị kết quả, số mục còn chờ và thời điểm đồng bộ hoàn tất.

Người khác chỉ thấy phần việc sau khi ứng dụng gửi thành công. Việc lưu trên máy không được hiển thị như đã gửi lên hệ thống.

Thiết bị nhận cũng cần bấm **Đồng bộ** khi đang dùng chế độ thủ công để lấy phần việc mới của đồng nghiệp. Ví dụ: người A đồng bộ để gửi ảnh và ghi chú; người B mở đúng công trình, bản vẽ và trang cần xem rồi bấm Đồng bộ để nhận cập nhật đó.

## 状态说明 / Ý nghĩa trạng thái

| Hiển thị | Ý nghĩa |
| --- | --- |
| Số cạnh nút Đồng bộ | Số cập nhật còn nằm trong hàng chờ của thiết bị, chưa được máy chủ xác nhận |
| Đang gửi… | Lượt đồng bộ đang xử lý hàng chờ |
| Đang nhận dữ liệu… | Ứng dụng đang lấy dữ liệu mới sau bước gửi |
| Còn mục chờ hoặc cần đối chiếu | Một phần công việc chưa gửi xong; mở Hàng chờ để xem từng mục |
| Thời điểm đồng bộ gần nhất | Lượt đồng bộ đã hoàn tất; không phải thời điểm máy vừa có Wi-Fi |

Nút bị khóa trong lúc đồng bộ để bấm nhiều lần không tạo các lượt gửi trùng nhau. Mục thất bại, xung đột hoặc mất quyền vẫn nằm trên thiết bị để đối chiếu; ứng dụng không tự ghi đè thay đổi của người khác.

## 自动同步 / Khi cần dùng lại tự động

Mở **Hàng chờ → Cách đồng bộ**, chọn **Tự động · cập nhật khi có mạng**. Tùy chọn được lưu riêng cho phiên nhân sự trên thiết bị. Bật tự động có thể gửi các công việc đang chờ khi có mạng.

Chọn lại **Thủ công · bấm Đồng bộ** để dừng các lượt gửi và cập nhật dữ liệu nền. Mở ứng dụng, chọn công trình/bản vẽ hoặc chủ động mở một chức năng vẫn có thể cần đọc dữ liệu cho thao tác đó; chế độ thủ công không có nghĩa mọi truy cập mạng đều bị tắt.

Các thao tác quản trị, cấp/thu hồi quyền và đăng nhập vẫn cần xác nhận trực tiếp trên hệ thống. Đồng bộ thủ công không thay đổi quyền truy cập của nhân sự.

Ứng dụng vẫn theo dõi những thay đổi về quyền truy cập để việc thu hồi quyền có hiệu lực. Phần nội dung bản vẽ, ghim và thông báo không duy trì đồng bộ liên tục khi ở chế độ thủ công; việc chuẩn bị bản vẽ ngoại tuyến tự động cũng dừng. Người dùng vẫn có thể chủ động bấm **Chuẩn bị ngoại tuyến** trước khi ra hiện trường.

## 每日操作 / Quy trình cuối ngày

1. Lưu các ghi chú và ảnh đang sửa.
2. Kết nối mạng, bấm **Đồng bộ** và giữ ứng dụng mở trong lúc gửi.
3. Kiểm tra kết quả. Nếu còn mục chưa gửi hoặc xung đột, mở **Hàng chờ** để xem và xử lý; các mục đó chưa được tính là đã đồng bộ.
4. Khi hàng chờ đã hết và dữ liệu mới đã nhận thành công, có thể kết thúc phiên làm việc.

Khi mất mạng, lưu công việc trên máy như bình thường trong phạm vi quyền ngoại tuyến đã có. Sau khi có mạng trở lại, chế độ thủ công chờ người dùng bấm Đồng bộ. Không xóa dữ liệu trình duyệt hoặc đổi tài khoản khi còn công việc chưa gửi; chức năng sao lưu hàng chờ hiện có vẫn dùng được.

Hàng chờ giữ tối đa **100 cập nhật**; một ghim có thể chiếm nhiều cập nhật, chẳng hạn lưu ảnh rồi bổ sung ghi chú. Từ 80 mục, ứng dụng nhắc hàng chờ gần đầy. Khi thấy nhắc này, đồng bộ sớm nếu có mạng thay vì đợi cuối ngày.

Sau khi phát hành bản cập nhật, tải lại **tất cả cửa sổ và tab SiteCam đang mở** để cùng sử dụng phiên bản và chế độ đồng bộ mới. Lưu ghi chú đang sửa trước khi tải lại; không xóa dữ liệu trình duyệt.

## 测试范围 / Kiểm chứng

Kiểm thử giao diện tại 320 px, 390 px và 1280 px kiểm tra nút, số cập nhật chờ, lựa chọn chế độ và bố cục không tràn ngang. Kiểm thử trình duyệt dùng các bộ xử lý thật của ứng dụng với dữ liệu máy chủ giả lập: lưu và xóa cục bộ; gửi ảnh trước ghi chú phụ thuộc; không tự gửi khi có mạng trở lại; gửi rồi nhận dữ liệu theo yêu cầu; chống bấm trùng; giữ lỗi và xung đột; khôi phục danh mục và ghim sau khi quyền được xác nhận lại; không nhận nhầm dữ liệu trang cũ khi chuyển trang giữa lượt đồng bộ; bật/tắt chế độ tự động; bỏ qua phản hồi của phiên đăng nhập đã kết thúc.

Các kiểm thử này không truy cập dữ liệu Firebase thật và không thay thế việc kiểm tra triển khai bằng tài khoản công trình thực tế.
