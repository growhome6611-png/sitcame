SITECAM V9.0.0 - PHAT HANH CHINH THUC NOI BO (goi ma nguon)
Ngay 09/12/2026. Nen: RC8.8. Chua trien khai Production trong moi truong bien tap.

1. PHAM VI
Giu camera va dau anh cu, so ghim, chup tu ghim moi tu luu/quay ve mat bang,
nhap 5 dong, hai loai an toan/chat luong, A-D, bao cao PDF, kieu ghim,
xem muot, thanh cong cu cam ung, hang cho RC8.7, lich su va SiteWarning.
Chi doi nhan phien ban, metadata PWA, version API va cache ung dung.
Khong doi schema, Firestore Rules, UID, khoa luu cuc bo, thuat toan dong bo.
Nhac han FCM theo lich van chi ho tro Preview, khong bat Production. FCM
thong bao su kien hien co va canh bao han trong app van giu nguyen.

2. TRUOC KHI PHAT HANH
- Tren Preview, cho tat ca thao tac dang cho dong bo xong. Kiem tra ca canh
  bao kho ban nhap cu. Sao luu hang cho/du lieu cu tu app; file ban nhap
  co the khong day du neu kho cu khong doc duoc. Khong xoa du lieu web,
  khong dang xuat, khong reset ma thanh vien. Giu Preview de truy cap cu.
- Sao luu Git main (tag/branch) va ghi lai deployment Production dang chay.
  Sao luu Firebase/Drive theo kha nang quan tri; xac nhan so cong trinh,
  ban ve, ghim, anh va quyen. Khong xoa/ghi de du lieu V7 hoac V8.
- Ap dung PATCH RC8.8 -> 9.0.0 tren nhanh v8-internal. Neu main cu hon,
  KHONG chi upload PATCH vao main: can merge toan bo nhanh sau khi review.
- Mo Preview on dinh, /api/internal phai tra HTTP 200 JSON co
  release = 9.0.0, configured = true. Day chi la kiem tra cau hinh,
  khong chung minh truy cap Firebase/Drive thanh cong.
- Thu 2 thiet bi voi cong trinh thu: chup, dau va so ghim, tu quay ve,
  luu note, mat mang/bat mang, dong bo dung ghim, xem anh, PDF, SiteWarning,
  quyen thanh vien va thu hoi quyen. Kiem tra Android, iOS va may tinh.

3. CAU HINH VERCEL PRODUCTION (truoc khi merge)
Vercel > project > Settings > Environment Variables, chon Production.
  SITECAM_V8_WEB_CONFIG       Firebase web app JSON cua V8/V9
  SITECAM_V8_SERVICE_ACCOUNT  Firebase service account JSON cung project
  SITECAM_V8_ADMIN            email quan tri dang su dung
  SITECAM_V8_ORIGIN           https://ten-mien-production (khong dau / cuoi)
  SITECAM_V7_DRAWING_ACCOUNT  tai khoan doc PDF Drive da duoc cap Viewer
  SITECAM_V8_VAPID_KEY        neu can FCM va da cau hinh
Kiem tra cac bien OAuth/Drive hien co, giu nguyen cac gia tri V7 can thiet.
Khong doi gia tri Preview, khong copy origin Preview vao Production.
Neu muon tiep tuc dung du lieu V8/V9 da dong bo tren Preview, dung CHINH
Firebase V8/V9 do cho Production; xac nhan du lieu thu co nen giu hay khong.
Khong dung cung Firebase project voi V7 neu SITECAM_V7_WEB_CONFIG ton tai:
API se tu choi cau hinh trung. Khong deploy Rules V8 vao project V7.
Firebase Authentication: them hostname Production vao Authorized domains,
kiem tra Google (admin) va Anonymous (member). Kiem tra gioi han API key,
quyen Drive, quota. Neu dung Google OAuth Drive, kiem tra authorized origin
va redirect URI theo cau hinh cu. Khong dua service account/secret vao Git.
Khong bat bo lap lich Production trong goi nay.

4. PHAT HANH
Xac nhan Vercel Production Branch (thuong la main). Tao pull request tu
v8-internal vao main, review thay doi va giai quyet xung dot neu co; merge
khi cac muc 2-3 dat. Vercel tao deployment Production. Kiem tra Ready,
truy cap ten mien chinh thuc /api/internal va /internal.html, xac nhan
phien ban, dang nhap admin, mo dung cong trinh va thu nghiem 2 may.
Khong can cai lai PWA neu van cung ten mien; mo lai trang de nhan cap nhat.
Neu chuyen tu Preview sang ten mien Production, trinh duyet tach localStorage,
IndexedDB, PWA va phien dang nhap theo origin. Thanh vien an danh co the can
tham gia lai bang ma cong trinh va UID moi, quan tri lien ket lai ky su/FCM.
Ghim, anh da dong bo tren Firebase cung project van dung duoc khi co quyen.
Du lieu Drive/cu chua dong bo khong tu chuyen. Van co che do /?legacy=1
tren cung origin de truy cap luong ban ve cu; khong dam bao di chuyen tu
origin khac. Sao luu/doi chieu truoc khi nhap du lieu, tranh nhap trung.

5. HOI PHUC NEU CO LOI
Dung mo rong su dung. Giu ban nhap tren thiet bi, sao luu neu co the.
Vercel > Deployments > chon ban Production truoc > Instant Rollback neu
co quyen/ho tro; hoac revert commit merge va redeploy. Rollback ma nguon
khong hoan tac Firebase/Drive va khong xoa du lieu moi. Can than vi ban cu
co the khong doc hang cho moi. Giu ca ban phat hanh, Preview va ban cu de
xu ly; khong xoa bo nho trang. Kiem tra Runtime Logs truoc khi sua.

6. KIEM THU NOI BO
19 script da chay thanh cong: 13 Node.js (RC6/7/8/8.1, photo-only,
Drive/bridge/quality/history/category/sync) va 6 Chromium (form, camera
mo phong, report, luu nhanh, photo-first, toolbar). Khong ket noi Firebase,
Drive, FCM hay Vercel that. Khong phai nghiem thu dien thoai that.
Gioi han: quota localStorage, kho cu co the chua khoi phuc, can mang khi
khoi dong moi; dong bo khi app dang hoat dong. Lich su cu co the thieu;
chua co phan quyen nha thau rieng, UID an danh chua di dong da thiet bi,
nhac han theo lich Production chua ho tro. Chua khoi phuc toan bo tuy chon
ngon ngu/dich/in/luu Drive cua bao cao cu. Goi nay khong thay doi cac gioi han.
