# SiteCam V10.3.26 — Cập nhật gói ngoại tuyến khi đồng bộ

## Vấn đề được xử lý

Khi gửi một ghi chú ở bản vẽ khác với bản vẽ đang xem, máy chủ có thể đã xác nhận và hàng chờ đã bỏ mục đó, trong khi gói ngoại tuyến vẫn giữ phiên bản cũ. Nếu đóng ứng dụng rồi mở lại không có mạng, ghi chú mới có thể chưa xuất hiện trong gói đã lưu. Trạng thái sẵn sàng trước đó cũng cần được hạ xuống ngay khi ứng dụng biết dữ liệu đã thay đổi.

## Hành vi của nút Đồng bộ

Với công trình đang chọn đã có gói **Chuẩn bị ngoại tuyến**, một lần bấm **Đồng bộ** thực hiện việc gửi hàng chờ, nhận dữ liệu mới và cập nhật lại gói ngoại tuyến của cả công trình. PDF đã lưu đủ và ảnh còn đúng phiên bản được sử dụng lại. Các trang ghim và dữ liệu thay đổi được kiểm tra, bổ sung để mở lại được khi không có mạng.

Với công trình chưa được chuẩn bị ngoại tuyến, nút **Đồng bộ** tiếp tục cập nhật danh mục, trang đang xem và thông báo. Người dùng chọn **Chuẩn bị ngoại tuyến** khi muốn lưu cả công trình trên thiết bị.

Nút **Chuẩn bị ngoại tuyến** vẫn chỉ chuẩn bị dữ liệu để sử dụng trên máy; hàng chờ được gửi khi người dùng bấm **Đồng bộ**. Chế độ thủ công tiếp tục giữ công việc trên thiết bị và không tự chạy các đợt tải toàn công trình khi mở trang hay kết nối lại.

## Trạng thái phản ánh phần đã hoàn thành

Ngay khi máy chủ xác nhận một cập nhật, gói ngoại tuyến liên quan được đánh dấu cần làm mới trước khi bỏ mục đã xác nhận khỏi hàng chờ. Trạng thái này được lưu trên thiết bị, nên chuyển bản vẽ hoặc đóng rồi mở lại ứng dụng không làm gói cũ tự trở thành sẵn sàng.

Nếu phần gửi đã thành công nhưng phần nhận bị dừng, mất mạng, lỗi tải ảnh hoặc không đủ dung lượng, ứng dụng giữ số mục đã gửi và báo đồng bộ chưa hoàn tất. Các mục đã hoàn tất xác nhận và đã rời hàng chờ không bị gửi lại khi thử tiếp. Nếu việc lưu xác nhận trên thiết bị gặp lỗi, mục đó được giữ trong hàng chờ; lần thử tiếp dùng lại mã thao tác cũ để máy chủ nhận diện cập nhật đã xử lý. Phần gói đã lưu thành công được giữ để tiếp tục bổ sung.

Những công trình khác có cập nhật đã gửi được đánh dấu cần làm mới. Chỉ gói của công trình đang chọn được làm mới đầy đủ trong lượt đồng bộ này. Người dùng chọn công trình khác rồi bấm **Đồng bộ** hoặc **Chuẩn bị ngoại tuyến** để cập nhật gói tương ứng.

## Thay đổi từ thiết bị khác và công việc đang chờ

Khi ứng dụng đọc được phiên bản ghim mới, danh sách bản vẽ mới hoặc danh mục nhà thầu/kỹ sư mới, trạng thái gói đã lưu phản ánh việc cần cập nhật. Thông tin này tiếp tục tồn tại sau khi chuyển trang, chuyển bản vẽ hoặc mở lại ngoại tuyến.

Công việc bị xung đột, bị chặn hoặc chưa được máy chủ xác nhận vẫn nằm trong hàng chờ. Các ghi chú đang chờ vẫn được hiển thị trên trang tương ứng khi mở ngoại tuyến, cùng dấu hiệu để phân biệt với dữ liệu đã xác nhận.

## Chuyển màn hình trong lúc cập nhật

Có thể xem trang hoặc bản vẽ khác trong cùng công trình khi gói đang được cập nhật. Khi đổi công trình, đổi tài khoản hoặc mất quyền, lượt cập nhật cũ dừng và không báo thành công cho lựa chọn mới.

## Kiểm thử trọng tâm

- Gửi ghi chú mới, ảnh mới và sửa ghi chú trên bản vẽ không đang mở; sau đó mở lại ngoại tuyến vẫn thấy dữ liệu vừa gửi.
- Gói cập nhật sử dụng lại PDF và ảnh đúng phiên bản đã có trên máy.
- Dừng hoặc lỗi tải sau khi gửi: số mục đã gửi được giữ, gói vẫn báo chưa đủ sau khi mở lại; thử lại phần nhận không gửi lại các mục đã hoàn tất xác nhận.
- Công trình chưa có gói không phát sinh tải toàn bộ khi bấm Đồng bộ.
- Hàng chờ xung đột vẫn tồn tại và hiện trên trang ngoại tuyến; nút chuẩn bị không tự gửi hàng chờ.
- Chuyển trang/bản vẽ trong cùng công trình tiếp tục được; đổi công trình/tài khoản dừng đúng phạm vi.
- Dữ liệu ghim, danh mục bản vẽ và danh mục phân công mới được nhận biết là cần cập nhật cả sau khi mở lại ứng dụng.
- Thông tin mới xuất hiện trong lúc đang chuẩn bị, kể cả lần chuẩn bị đầu tiên, không được che khuất bởi kết quả của lượt tải cũ.
- Khi một cửa sổ khác đánh dấu gói chưa cập nhật, lượt chuẩn bị đang chạy không được ghi đè trạng thái đó thành sẵn sàng.

Kiểm thử dùng dữ liệu giả lập cục bộ, PDF tự tạo, chữ ký giấy phép thử nghiệm và kho lưu thực của trình duyệt; không truy cập dữ liệu công trình thật.
