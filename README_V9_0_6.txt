SiteCam V9.0.6 - Startup recovery hotfix

Cap nhat tren nhanh v8-internal. Giai nen PATCH va upload tat ca cac tep, giu nguyen thu muc. Vercel Ready, mo /internal.html?v=90006 va nhan Ctrl+F5 neu can. Khong xoa du lieu trinh duyet, khong dang xuat, khong thay Firebase hay main.

V9.0.5 hien HTML nhung co the bi dung truoc khi module chay. Chua xac dinh duoc nguyen nhan tren Vercel thuc te. V9.0.6 dung loader co bat loi import/evaluation, timeout 15 giay cho tai module, timeout 20 giay cho API cau hinh va nut tai lai an toan. Dong bo phien ban module khoi dong, khai bao MIME JavaScript va no-store. Khong sua du lieu, quyen, hang cho hoac thuat toan loc.

Neu van loi, F12 > Console va Network, tai lai trang, chup dong loi do (khong hien token, header Authorization, gia tri bien moi truong). Kiem tra /api/internal tra JSON release 9.0.6 va configured:true; khong gui gia tri config bi mat. Neu API loi, kiem tra Vercel Runtime Logs.

Kiem thu: test_v906_boot.py (module graph that, API/Firebase mo phong), test_internal_rc81.cjs, test_v905_contractors.py, test_v903_pin_lifecycle.cjs, test_v902_local_first.py, test_v901_queue.py. Khong kiem thu Vercel/Coc Coc that. Khong bao dam loi trien khai da het khi chua co logs.
