# SiteCam V10.3.21 — Mã nhân sự dùng chung nhiều công trình

## Phạm vi bản thử nghiệm

Mỗi nhân sự có một định danh cố định trong danh bạ công ty và một mã ST dùng chung cho các hồ sơ công trình được quản trị viên liên kết rõ ràng. Mã không tự suy đoán người từ tên, đơn vị hoặc chức vụ.

| Thao tác | Kết quả |
| --- | --- |
| Nhập mã dùng chung | Tham gia các công trình đủ điều kiện; mỗi công trình giữ vai trò/chức danh riêng |
| Đăng nhập lại trên cùng thiết bị | Không chiếm thêm lượt thiết bị |
| Thiết bị thứ tư | Bị từ chối; giới hạn 3 áp dụng chung cho mã, không nhân lên theo số công trình |
| Thêm liên kết công trình | Thiết bị đang được cấp quyền nhận công trình qua cập nhật nền, không đổi mã |
| Bỏ liên kết một công trình | Thu hồi quyền dùng chung ở công trình đó; giữ quyền ở công trình khác |
| Thu hồi một thiết bị | Thiết bị đó mất mọi quyền từ mã chung và không dùng lại được mã hiện tại; hai thiết bị khác vẫn hoạt động |
| Cấp lại mã | Mã cũ và các phiên dùng mã cũ mất quyền trực tuyến; cần nhập mã mới |
| Thu hồi mã | Mọi quyền được cấp bởi mã chung bị thu hồi; dữ liệu ghim, ảnh và lịch sử không bị xóa |

Mỗi nhân sự được liên kết tối đa 30 công trình, một hồ sơ nhân sự trong mỗi công trình. Vai trò hỗ trợ chỉ xem; kỹ sư và vai trò giám sát/quản lý tiếp tục dùng chính sách thao tác hiện có.

## Thao tác quản trị

1. Mở **Quản trị → Danh bạ nhân sự công ty**. Tạo hoặc chọn đúng nhân sự.
2. Tại từng công trình, liên kết hồ sơ nhân sự đã có. Hồ sơ phải thuộc vai trò kỹ sư, giám sát, quản lý hoặc hỗ trợ.
3. Mở **Mã nhân sự dùng chung nhiều công trình** và kiểm tra danh sách công trình, vai trò, điều kiện truy cập.
4. Chọn **Tạo mã**, sao chép mã và gửi riêng cho đúng người. Mã vừa cấp được ẩn sau hai phút hoặc khi đóng bảng/đổi nhân sự.
5. Thành viên nhập mã trong phần đăng nhập hiện có rồi chọn công trình từ danh sách.
6. Quản trị viên có thể thu hồi thiết bị, bỏ liên kết công trình, cấp lại hoặc thu hồi toàn bộ mã ngay trong bảng này.

Thiết bị đang kết nối theo dõi danh sách công trình qua Firestore và cập nhật liên kết khi mở phiên, khi trở lại trực tuyến/ứng dụng, hoặc mỗi 30 giây. Máy chủ và Firestore luôn kiểm tra quyền hiện tại khi xử lý dữ liệu. Giao diện kiểm tra lại quyền trước khi mở lại công trình sau khi vai trò thay đổi.

## Dữ liệu cũ và giới hạn cần hiểu

**Không tự chuyển đổi quyền cũ.** Thành viên đã vào một công trình bằng mã riêng cũ hoặc mã SC vẫn giữ nguyên quyền đó. Mã dùng chung chỉ thêm quyền vào các vị trí thành viên còn trống hoặc đã thuộc đúng định danh dùng chung. Nếu thiết bị đã có quyền cũ ở toàn bộ công trình được liên kết, thao tác nhập mã chung sẽ báo chưa có công trình đủ điều kiện. Khi thử bản này, dùng hồ sơ trình duyệt/phiên thành viên riêng; không xóa bộ nhớ ứng dụng hoặc bản nháp để đổi phiên. Việc chuyển một thiết bị đang dùng mã cũ sang mã chung chưa nằm trong bản này.

Do quyền cũ độc lập, thu hồi mã chung không thu hồi quyền đã cấp bằng mã cũ. Muốn thu hồi quyền cũ phải dùng chức năng quản lý mã/hồ sơ tương ứng. Không gộp người hoặc thay chủ thiết bị chỉ vì trùng tên.

**Giới hạn thiết bị dựa trên Firebase UID của phiên thành viên**, không dựa trên số sê-ri điện thoại. Một hồ sơ trình duyệt/cài đặt ứng dụng giữ UID sẽ dùng lại cùng lượt; một phiên ẩn danh mới có thể chiếm lượt mới. Thu hồi một thiết bị giải phóng lượt đó và chặn UID cũ với mã hiện tại. Cấp lại mã cho phép quản trị viên chọn lại các thiết bị dùng mã mới.

**Ngoại tuyến:** không thể xóa từ xa nội dung đã được tải xuống khi thiết bị không có mạng. Quyền đọc ngoại tuyến đã ký vẫn theo giới hạn hiện hành của ứng dụng, tối đa khoảng 8 giờ. Khi nhận được thay đổi quyền, giao diện dừng đọc nội dung công trình, vô hiệu hóa thao tác lưu và gỡ quyền ngoại tuyến đã lưu cho công trình đó. Ghi chú đang mở, ảnh vừa chọn và hàng chờ chưa đồng bộ được giữ để người dùng đối chiếu. Máy chủ sẽ từ chối đồng bộ vào công trình khi không còn quyền.

**Thông báo:** đăng ký nhận push, chọn người nhận và gửi nhắc hạn đều kiểm tra quyền chung hiện tại. Danh sách dự án push hỗ trợ tối đa 30 công trình; bảng thông báo trong ứng dụng giữ giới hạn hiển thị 20 công trình hiện có.

## Triển khai Preview riêng

Nhánh này chưa mở tính năng ở Production. Cấu hình Firebase/Vercel và Firestore Rules phải thuộc môi trường thử nghiệm riêng, dùng dữ liệu và tài khoản thử nghiệm. Không dùng tài khoản dịch vụ Firebase Production cho Preview.

Điều kiện máy chủ phải đồng thời thỏa mãn:

```text
VERCEL_ENV=preview
SITECAM_MULTI_ADMIN_PILOT=1
SITECAM_MULTI_RULES_VERSION=10.3.21
SITECAM_MULTI_PILOT_PROJECT_ID=<ID Firebase thử nghiệm>
SITECAM_MULTI_PRODUCTION_PROJECT_ID=<ID Firebase chính thức>
```

ID thử nghiệm phải trùng `SITECAM_V8_WEB_CONFIG.projectId`, trùng tài khoản dịch vụ thử nghiệm và khác ID Production. Cả hai ID phải được cấu hình. `SITECAM_V8_ORIGIN` phải là chính xác origin Preview đang dùng. Các thiết lập V8 thông thường vẫn bắt buộc. Kho mã cần `SITECAM_CODE_VAULT_KEY` 32 byte dưới dạng 64 ký tự hex; giữ khóa ở biến môi trường, không đưa vào mã nguồn.

Trước khi đặt `SITECAM_MULTI_RULES_VERSION`, triển khai tệp `firestore.rules` của cùng bản này tới Firebase thử nghiệm. Biến này là xác nhận cấu hình của người triển khai, không tự triển khai hay tự kiểm tra nội dung Rules trên Firebase. Thiếu bất kỳ điều kiện nào, giao diện và API không cho kích hoạt mã dùng chung. Trường trong yêu cầu HTTP không thể bật tính năng.

Không có bước tự động triển khai Rules hoặc thay đổi Firebase thật trong bộ kiểm thử.

## Kiểm thử

Chạy kiểm thử chính sách và thông báo không cần Firebase thật:

```bash
npm run test:multi
node test_v913_push.cjs
node test_v9012_reminders.cjs
```

Kiểm thử tích hợp dùng Firestore Emulator, Java 21 và Node 22. Công cụ kiểm thử được cài ở thư mục riêng, không thêm phụ thuộc lớn vào gói chạy Production:

```bash
npm install --prefix ../sitecam-test-tools --ignore-scripts --no-package-lock firebase-tools@15.39.0 @firebase/rules-unit-testing@6.0.0 firebase@13.5.0 firebase-admin@13.10.0
export NODE_PATH="$(cd ../sitecam-test-tools/node_modules && pwd)"
../sitecam-test-tools/node_modules/.bin/firebase emulators:exec --config firebase.v10321-test.json --project demo-sitecam-v10321-rules --only firestore 'npm run test:multi:emulator'
```

Hai bộ kiểm thử dùng ID `demo-` riêng. Mã kiểm thử từ chối chạy nếu `FIRESTORE_EMULATOR_HOST` không trỏ localhost. Chúng kiểm tra luồng API trên SDK thật, cạnh tranh lấy lượt thiết bị, thu hồi đồng thời với cập nhật nền, rollback, giới hạn 30 công trình và quyền đọc Firestore.

Kiểm thử giao diện dùng Playwright và dữ liệu giả, không đăng nhập Firebase thật:

```bash
python -m pip install playwright==1.62.0
python -m playwright install chromium
python test_v10321_ui.py
```

Kích thước kiểm thử: 390 px và 1280 px. Bao gồm trạng thái nút, cấp/thu hồi mã, đổi nhân sự khi yêu cầu chưa trả về, vai trò riêng từng công trình và giữ ghi chú/ảnh/hàng chờ khi quyền bị thu hồi.

GitHub Actions trong `.github/workflows/v10321-multi-test.yml` chạy ba nhóm kiểm thử này trên commit được đẩy lên nhánh.

## Chi tiết kỹ thuật phục vụ bảo trì

Các collection dùng thêm gồm `sitecamV8People`, `sitecamV8PeopleLinks`, `sitecamV8MultiCredentials`, `sitecamV8MultiCodes` và `sitecamV8MultiDevices`. Mã được tra cứu bằng SHA-256; bản cần cấp cho quản trị viên được mã hóa AES-256-GCM theo cơ chế kho mã hiện có. Không ghi mã rõ vào collection hoặc thông báo lỗi.

Mỗi quyền dùng chung mang `multiPersonId`, `multiInviteId`, `multiLinkKey`, `multiRevision`. Cả API, Rules và thông báo kiểm tra credential hiện tại, UID trong danh sách thiết bị, liên kết công trình, trạng thái hồ sơ, phiên bản thế hệ dự án và vai trò. Có bất kỳ trường nhận dạng chung nào nhưng dữ liệu không đầy đủ thì bị từ chối, không trở về quyền cũ.

Đăng nhập và cập nhật quyền dùng transaction. Danh sách UID được giữ trên một credential nên hai thiết bị tranh lượt cuối không thể cùng được chấp nhận. Cấp lại/thu hồi cập nhật credential, binding và bản ghi thành viên trong cùng transaction. Thu hồi vẫn thực hiện được khi danh bạ có liên kết trùng hoặc hỏng; trạng thái quản trị hiển thị cảnh báo để xử lý riêng.

Các thao tác mới: `multiStatus`, `multiIssue`, `multiRevoke`, `multiDeviceRevoke`, `multiPreflight`, `multiRefresh`, `peopleUnlink`; thao tác `join` hiện có tự nhận diện mã chung qua chỉ mục máy chủ. `multiRefresh` tự suy ra nhân sự từ UID đã xác thực, không nhận định danh nhân sự từ trình duyệt.
