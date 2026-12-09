SITECAM V9.0 RC8.1 - API STARTUP HOTFIX

Cach cap nhat: giai nen goi PATCH tich luy RC5/RC6/RC7/RC8 -> RC8.1,
ghi de dung duong dan trong nhanh v8-internal. Khong dua len main.
Thu muc api phai chua api/internal.js. Cac file internal_*.cjs moi
phai nam o thu muc goc, khong dua vao api. Khong xoa file cu, IndexedDB,
localStorage, Firebase, hoac thay doi quyen / cau hinh nhac han.

Sau khi Vercel Ready, mo /api/internal tren cung ten mien Preview.
Ket qua mong doi: JSON co release=9.0.0-rc.8.1, configured=true.
Neu configured=false: kiem tra cac bien SITECAM_V8_* hien co trong Preview,
khong tao moi Firebase. Neu HTTP 500/503 hoac server_module_error:
kiem tra Vercel Runtime Logs (Functions), loc /api/internal; chup loi,
che token, email, service account, private key va cac gia tri env.
Neu 401/403: kiem tra Deployment Protection. Neu 404: kiem tra root directory
va thu muc api. Neu API JSON OK nhung giao dien cu, tai lai trang (khong
xoa du lieu web). Nhac han theo lich van tat neu chua cau hinh RC8.

Thay doi: tach CJS may chu tu ESM trinh duyet; bat loi nap module trong API;
phan tich phan hoi HTTP an toan, nut Tai lai, doi version cache va khong cache
module API client. Khong thay doi du lieu ghim, duong dan Firebase, Drive,
quyen truy cap hay logic nhac han. Neu sua internal_management.mjs hoac
internal_assignment.mjs ve sau, cap nhat ban CJS tuong ung va chay test RC8.1.

Kiem thu cuc bo Node 22: test_internal_rc6, rc7, rc8, rc81,
test_manual_master, test_sync_recovery deu PASS. Tai hien ERR_REQUIRE_ESM
tren RC8 cu khi tat require(ESM), RC8.1 khoi dong duoc trong dieu kien do.
Chua truy cap duoc endpoint Vercel that, chua xem Runtime Logs, chua xac nhan
nguyen nhan production/preview va chua nghiem thu tren dien thoai.
