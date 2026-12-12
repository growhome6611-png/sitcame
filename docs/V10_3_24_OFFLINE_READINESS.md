# SiteCam V10.3.24 — Chuẩn bị trước hiện trường, đồng bộ cuối ngày

## Mục tiêu

Khi dùng đồng bộ thủ công, ứng dụng dừng các lượt tải dữ liệu nền để giảm tải cho điện thoại. Bản vẽ đã lưu có thể mở rất nhanh, nhưng màn hình cũ vẫn ghi “Ngoại tuyến: chưa kiểm tra”, nên người dùng không biết dữ liệu đã lưu đủ hay chưa.

Bản cập nhật đưa thao tác chuẩn bị và kiểm tra lên ngay màn hình bản vẽ. Trạng thái ngoại tuyến được trình bày theo dữ liệu đã kiểm tra, có phạm vi cụ thể và thông tin còn thiếu.

## Quy trình sử dụng

1. **Trước khi đi hiện trường:** chọn công trình và bản vẽ, bấm **Chuẩn bị ngoại tuyến** khi có mạng. Nút nhanh này chuẩn bị bản vẽ đang mở, bao gồm PDF, chương trình cần mở lại, quyền ngoại tuyến, ghim và ảnh trang hiện tại trong giới hạn bộ nhớ.
2. **Kiểm tra trước khi mất mạng:** bấm **Kiểm tra đã lưu**. Xem PDF, chương trình, thời hạn quyền, số trang ghim và số ghim có đủ ảnh. Trạng thái trên màn hình chính và kết quả trong bảng chi tiết phản ánh cùng lần kiểm tra.
3. **Trong ngày:** chụp ảnh, nhập ghi chú và bấm Lưu. Dữ liệu được giữ trên thiết bị; báo cáo PDF/ảnh vẫn sử dụng dữ liệu đã lưu theo cơ chế V10.3.23.
4. **Cuối ngày:** bấm **Đồng bộ** khi có mạng để gửi các cập nhật đang chờ và nhận dữ liệu mới.

Để chuẩn bị nhiều bản vẽ, mở biểu tượng Wi-Fi → **Bản vẽ ngoại tuyến** → **Chuẩn bị các bản vẽ công trình**. Trong chế độ thủ công, chuẩn bị một bản vẽ không tự bắt đầu tải cả công trình.

## Ý nghĩa các thao tác

| Thao tác | Phạm vi |
| --- | --- |
| Chuẩn bị ngoại tuyến | Bản vẽ đang mở và dữ liệu cần dùng ngoại tuyến; dùng lại PDF đã lưu đủ. |
| Kiểm tra đã lưu | Đọc trạng thái lưu trữ, quyền và bộ chương trình; không tải thêm ảnh/PDF hoặc gửi hàng chờ. |
| Chuẩn bị các bản vẽ công trình | Chuẩn bị PDF và quyền của các bản vẽ trong công trình, ghim/ảnh trong giới hạn bộ nhớ. |
| Đồng bộ | Gửi thay đổi đang chờ, rồi nhận cập nhật theo phạm vi đồng bộ hiện có. |

Con số cạnh nút **Đồng bộ** là số cập nhật chờ gửi. Nó không phải tiến độ tải ngoại tuyến. Wi-Fi màu xanh cho biết thiết bị có kết nối mạng; trạng thái ngoại tuyến nằm trong khung riêng.

## Tự kiểm tra dữ liệu đã có trên máy

Ứng dụng kiểm tra một lượt khi mở bản vẽ hoặc chuyển trang, khi quay lại cửa sổ ứng dụng sau khoảng nghỉ, và sau một lượt đồng bộ. Kiểm tra này đọc bộ nhớ thiết bị, kiểm tra bộ chương trình đã lưu và xác minh giấy phép đã có; không gọi API dữ liệu công trình, không cấp lại quyền, không tải PDF/ảnh và không ghi hay gửi hàng chờ. Khi dữ liệu hoặc quyền đã kiểm tra đến hạn hết hiệu lực, trạng thái được kiểm tra lại để không giữ dấu “đã đủ” quá thời hạn.

Việc chuẩn bị dữ liệu vẫn là thao tác riêng do người dùng bấm. Trong chế độ thủ công, kiểm tra lại không bật tải nền, và chuẩn bị xong bản vẽ hiện tại không tự chuyển sang chuẩn bị toàn bộ công trình. Thời điểm kiểm tra hiển thị bên cạnh các số lượng đã lưu.

## Trạng thái ngoại tuyến

Màn hình ghi rõ bản vẽ hoặc trang được kiểm tra, số lượng dữ liệu đã lưu và phần còn thiếu. Có thể gặp các nhóm trạng thái sau:

- **Đã lưu đủ trong phạm vi kiểm tra:** PDF, chương trình, quyền còn hạn, các trang ghim cần kiểm tra và ảnh của trang hiện tại đều đủ.
- **Đã lưu một phần:** có dữ liệu dùng được nhưng còn thiếu trang ghim, ảnh hoặc thành phần cần mở lại. Không hiển thị hoàn tất 100% cho dữ liệu chưa đầy đủ.
- **Quyền ngoại tuyến hết hạn/chưa có:** cần có mạng và chuẩn bị lại quyền trước khi đóng rồi mở ứng dụng ngoại tuyến.
- **Chưa kiểm tra/không kiểm tra được:** chưa có đủ kết quả để xác nhận. Đây không phải kết luận rằng dữ liệu đã bị xóa hoặc bộ nhớ trống.

“Có thể mở lại bản vẽ” và “đã lưu đủ dữ liệu trong phạm vi kiểm tra” là hai mức khác nhau. Ví dụ, PDF có thể mở được nhưng ảnh lỗi của trang đang xem vẫn còn thiếu; màn hình phải thể hiện phần thiếu đó.

## Phạm vi và giới hạn

- Bộ nhớ ghim giữ tối đa **30 trang / 4 MiB**; bộ nhớ ảnh giữ tối đa **24 ghim / 24 MiB** theo cơ chế hiện có.
- Chuẩn bị bản vẽ hiện tại kiểm tra ghim của bản vẽ và ảnh trang đang xem. Chuẩn bị công trình phân bổ giới hạn ghim/ảnh giữa các trang đã chọn.
- Quyền ngoại tuyến và dữ liệu xác nhận có thời hạn. Xem thời gian còn lại trong kết quả kiểm tra.
- Dữ liệu đang chờ gửi được giữ riêng; kiểm tra hoặc chuẩn bị ngoại tuyến không xác nhận đã gửi và không xóa các cập nhật này.
- Mọi thao tác và kết quả gắn với tài khoản, công trình, bản vẽ và trang hiện tại. Đổi phạm vi phải loại bỏ kết quả cũ đang trả về.
- Ghim nhập từ SiteCam cũ được chuẩn bị kèm thông tin nguồn cần cho báo cáo, như nhà thầu và hạn khắc phục. Cả chuẩn bị bản vẽ hiện tại và chuẩn bị công trình đều lưu phần này theo đúng phiên bản; kiểm tra không đánh dấu đủ nếu ảnh đã có nhưng thông tin nguồn còn thiếu.

## Tương thích

Đồng bộ thủ công tiếp tục là mặc định. Các nút chuẩn bị vẫn hoạt động trong chế độ này và không bật lại tải nền liên tục. Quyền truy cập, định dạng hàng chờ và dữ liệu máy chủ sử dụng cơ chế đang có.

Sau khi cập nhật, lưu ghi chú đang sửa rồi tải lại ứng dụng. Có thể bấm **Kiểm tra đã lưu** để xem tình trạng hiện tại và **Chuẩn bị ngoại tuyến** nếu chương trình hoặc dữ liệu còn thiếu.
