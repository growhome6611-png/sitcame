SITECAM WEB V7.0.1 - SPARK PILOT / TIET KIEM FIREBASE (06/12/2026)

Phien ban nay phat trien tu V7.0.0 (camera tu V6.23.7). Camera, Drive, PDF, kho dich, SiteWarning va du lieu cu giu nguyen. V7 la cong quan ly rieng, can Firebase + Vercel. Khong tu dong chuyen du lieu cu, khong tu gui anh/du lieu len Firebase khi chup. Chi gui khi nguoi dung xac nhan.

1. Chuc nang da trien khai
- Dang nhap Google Firebase; API kiem tra ID token va thu hoi phien (verifyIdToken(token,true)), email da xac minh, nguon Google va quyen tren tung du an. Khong dung ten tu nhap lam danh tinh. Chi nguoi co email trong danh sach moi xem duoc du an (tru cap cong ty duoc cau hinh).
- Quan tri vien tao du an, hang muc, nha thau, danh muc tai khoan. Giam doc du an chinh sua danh muc du an minh, khong tu cap them giam doc hoac vai tro cap cong ty. Cap cong ty duoc cap qua bien moi truong Vercel. Moi email co mot vai tro trong mot du an, co the phu trach nhieu hang muc.
- Giao loi: hang muc + an toan/chat luong + nha thau (co the chua biet) + mo ta + han + anh xem truoc. May chu xac dinh nguoi nhan la ky su dung chuyen mon cua hang muc, ban quan ly du an, chu/quan ly nha thau duoc giao. Phai co it nhat mot ky su chuyen mon duoc phan cong. Co the phan cong nha thau sau. Ngay han qua khu duoc giu cho loi cu.
- Hop nhiem vu ca nhan: chi tai theo yeu cau, khong polling 60 giay. Moi trang toi da 20 loi. Kiem tra revision truoc khi doc lai danh sach, tai trang tiep theo cursor. Chua co Web Push, FCM, gui email, Feishu hoac nhac qua han dinh ky khi tat app. Nhan tiep nhan la thao tac chu dong, khong dong nghia doc/da nhan push.
- Nha thau chi doc loi cua minh, co the tiep nhan, bat dau sua, gui anh sau sua. Khong tu lap loi/duyet/doi han. Loi cap cong ty can ky su dung chuyen mon/ban quan ly du an duyet so bo; sau do Phong cong trinh/quan tri vien xac nhan cuoi. Cap cong ty khong tu duyet so bo. Loi noi bo duoc duyet theo vai tro. Ly do bat buoc khi tu choi/mo lai. Thoi gian may chu, version chong ghi de, giao dich Firestore.
- Tu ghim cu: mo Khac phuc & nghiem thu > Gui loi len cong V7. Xem ban nhap, chon du an V7/hang muc/loai/nha thau, xac nhan gui. Anh goc van o SiteCam/Drive; V7 chi luu anh JPEG xem truoc (toi da 64000 ky tu data URL/anh moi; anh cu van doc duoc). Ghim goc, trang thai cu khong dong bo nguoc V7. Khong chuyen toan bo du lieu V6 sang V7. Thu lai cung request ID/cung email/cung du an khong tao loi trung; khac tai khoan co the tao trung. Khong gui tu ban sao phuc hoi.
- Portal /company.html: hien ten ban ve, ma ghim, trang va toa do tuong doi; KHONG co ban ve PDF thuc/ghim tren nen ban ve. Chua co link mo ghim truc tiep tren may nguoi nhan. Chua co dashboard tong hop 5 du an, KPI, push, tu dong chuyen anh luong goc.
- Gioi han thi diem: 100 du an; 100 hang muc, 100 nha thau, 300 tai khoan/du an; danh sach 20 loi moi trang, sap xep updatedAt giam dan va ID de phan trang; thong ke va tim kiem chi trong trang hien tai; nhat ky toi da 300 su kien va gioi han dung luong 800 KB/loi. Chua thu tai 100 ky su dong thoi. Neu revision thay doi khi tai trang tiep, quay ve trang dau. Du lieu V7 can sao luu Firestore rieng; ZIP sao luu V6 khong bao gom V7.

2. Cai dat GitHub/Vercel
- Nen tao deployment thi diem rieng truoc khi ap dung cho cong ty. Cap nhat toan bo ZIP vao dung cau truc repository. Khong xoa du lieu trinh duyet, khong xoa thu muc Drive.
- File moi: company.html, company_portal.css, company_portal.js, company_bridge.js, company_core_v7.cjs, package.json, firestore.rules, api/company.js. File doi: index.html, workspace.js, service-worker.js, vercel.json. API/company.js phai nam trong thu muc api da co. Khong can tao thu muc moi.
- Vercel Framework Preset Other, Node.js 22.x, install dependencies (npm install). Khong can build framework. Firebase Admin SDK la dependency may chu. Khong can npm install tren dien thoai. Chua xac nhan deployment that.

3. Tao Firebase rieng cho V7 (khong dung chung voi app khac khi ap dung rules)
A. https://console.firebase.google.com/ -> Add project. Tao du an thi diem.
B. Authentication -> Get started -> Sign-in method -> Google -> Enable; chon support email. Settings -> Authorized domains -> them ten mien Vercel (khong kem https:// hay duong dan). Dang nhap popup; trinh duyet phai cho phep popup. Neu popup bi chan tren PWA, mo trang portal bang Chrome/Safari binh thuong.
C. Firestore Database -> Create database -> Standard/default database, production mode. Chon vung phu hop (khong the thay doi tuy y sau khi tao). Rules -> copy noi dung firestore.rules -> Publish. Quy tac deny-all cho truy cap client; API Vercel su dung Admin SDK va tu kiem tra quyen. Khong mo rule allow all. Khong cap quyen truc tiep Firestore/Drive chua toan bo loi cho nha thau.
D. Project settings -> General -> Your apps -> Add web app (</>) -> lay firebaseConfig JSON (apiKey, authDomain, projectId, appId, messagingSenderId...). Day la cau hinh web cong khai, KHONG phai service account.
E. Project settings -> Service accounts -> Firebase Admin SDK -> Generate new private key. Giu JSON bi mat, khong tai len GitHub, khong chia se trong chat. Neu IAM co han che, can quan tri vien du an. Can quyen Firestore va Firebase Auth server. Luu key trong bien moi truong Vercel bao mat, thu hoi neu lo.

4. Vercel -> Project -> Settings -> Environment Variables
SITECAM_V7_WEB_CONFIG = JSON firebaseConfig (mot dong, dung dau ngoac kep, khong co 'const firebaseConfig =')
SITECAM_V7_SERVICE_ACCOUNT = toan bo JSON private key service account (khong dung dau ngoac kep boc ca JSON)
SITECAM_V7_ADMINS = gmail quan tri, vi du admin@example.com (co the nhieu email cach nhau dau phay; thay bang email that)
SITECAM_V7_DEPARTMENT = gmail cac thanh vien Phong cong trinh, cach nhau dau phay (co the de trong neu chua co)
SITECAM_BASE_URL = https://sitecam-web.vercel.app (hoac ten mien thi diem that, khong co dau / cuoi)
Cau hinh Production (va Preview chi neu dung domain tuong ung). Redeploy. Test /api/company GET chi tra configured va web config cong khai, khong tra key bi mat. V6 API xac thuc cu neu co khong thay doi.

5. Bat dau su dung
- Mo https://sitecam-web.vercel.app/company.html (hoac domain thi diem). Hoac SiteCam -> Cong cu tuan tra -> Dieu hanh & bao cao -> Cong quan ly V7.
- Dang nhap Gmail quan tri da khai bao. Them cong trinh P1; tao hang muc A/B; tao nha thau NT01/NT02; them tai khoan giam doc, ky su an toan/chat luong, chu va quan ly nha thau. Danh dau hang muc phu trach cho ky su. Luu. Chua co du lieu demo that san trong Firestore.
- Giam doc dang nhap cung portal, chinh sua nhan su du an minh. Nha thau truy cap portal rieng, khong duoc cap quyen vao thu muc Drive chung. Moi nguoi su dung profile trinh duyet rieng; khong cho nha thau muon may/profile ky su co du lieu V6.
- Phong cong trinh chon cong trinh/hang muc/loai loi, chon nha thau, xem du kien nguoi nhan, xac nhan gui. Ky su dang nhap portal de xem va tiep nhan. Anh sau sua duoc tai len portal, nghiem thu 2 cap.
- Test voi 1 du an, 2 nha thau, 2 ky su (an toan va chat luong), 1 giam doc, 1 Phong cong trinh. Dung Gmail rieng cho moi vai tro. Test tai khoan nha thau A khong thay loi B va khong the nghiem thu; test thu hoi quyen; test ghi dong thoi. Khong cap quyen truy cap Drive chung cho nha thau.

6. Kiem thu va gioi han
- Da kiem thu Node core va API bang kho Firestore gia lap: kiem tra quyen, phan cong, tu choi sai du an/nha thau/chuyen mon, ID token bi thu hoi gia lap, CSRF origin, tao lai request, nghiem thu 2 cap, anh bat buoc, version va huy quyen. Chromium 360px: giao loi, xem nhiem vu, sua phan cap voi API gia lap. Kiem tra cu phap JS va ZIP.
- Chua ket noi Firebase/Gmail/Vercel that, chua npm install Firebase Admin trong moi truong nay, chua thu tai, chua thu camera/PWA truc tiep. Trinh duyet moi truong chan dia chi thu nghiem nen UI duoc test tach rieng. Chi trien khai thi diem sau khi cau hinh rules/bao mat va kiem tra that. Firestore co han muc va chi phi theo su dung; Da bo polling ca trong portal; camera khong thay doi. Can theo doi chi phi, sao luu va phan quyen. Khong dua anh/du lieu nhay cam vao Firebase neu chua duoc cong ty cho phep.

7. V7.0.1: Toi uu chi phi va cau hinh Spark
- Dung goi Spark, Standard, mot database default. Khong lien ket thanh toan/Blaze cho dot thi diem. Firebase khong phai da duoc tao hay cau hinh boi tac gia. Nguoi quan tri tu thuc hien muc 3-4.
- CAN LAM THEM TRUOC KHI THU TAI: Tao 3 composite indexes trong Firestore Console -> Indexes -> Composite -> Create index, collection ID issues, Query scope Collection.
  1) contractorId ASC, updatedAt DESC
  2) areaId ASC, updatedAt DESC
  3) type ASC, areaId ASC, updatedAt DESC
  Firestore tu them __name__ cung huong voi updatedAt. Cho den khi status Enabled.
  Tuy chon tren may tinh: cai Firebase CLI, firebase login, firebase deploy --only firestore:rules,firestore:indexes --project <PROJECT_ID> tai thu muc giai nen. Chi dung Firebase project rieng cho SiteCam; kiem tra canh bao xoa index/rules truoc khi xac nhan. Khong ap dung cho Firebase dung chung voi app khac.
- File firestore.indexes.json cung dinh nghia mien lap chi muc don cho before, after, history, acks, description, translation, location (khong dung de truy van). Co the cau hinh trong Indexes -> Single field -> Add exemption, collection group issues, tat indexes cho cac truong nay. Khong tat chi muc updatedAt, areaId, contractorId, type.
- Moi lan mo/kiem tra hop nhiem vu van xac thuc Google va doc 1 document du an. Neu revision va vai tro khong doi, dung trang dau trong RAM, khong truy van issues. Khong luu cache V7 xuong localStorage/IndexedDB. Khi het quyen/loi tai, an danh sach cu. Mo lai sau dong tab se tai lai. Revision thay doi khi tao/chuyen trang thai loi hoac thay doi phan cap; them 1 document write du an moi lan doi loi. Co the co tranh chap write khi dong thoi rat nhieu; chua thu tai.
- Moi query lay toi da 21 document (20 + 1 kiem tra trang tiep), ky su nhieu hon 30 hang muc can toi da 4 query cho 100 hang muc. Khong lay truong anh va history khi doc danh sach. Field mask giam byte truyen, KHONG giam so document reads. Anh chi tai khi mo chi tiet. Co the co phi/han muc index-entry reads, query rong, doc phan cap, retry, xac thuc, thao tac chi tiet. Khong phai han muc cung tong theo ngay.
- Anh xem truoc moi gioi han 64,000 ky tu data URL (edge toi da 720px), khong sua anh goc V6. Anh preview V7 van nam trong Firestore; neu 500 loi moi/ngay voi 2 anh dat gioi han thi rieng preview toi da 64 MB/ngay, se cham 1 GiB sau khoang 17 ngay hoac som hon do metadata/index. Anh lap truc tiep V7 chi co preview, chua co upload anh goc len Drive tu V7. Khong trien khai 500 loi/ngay dai han truoc khi co kho anh rieng va quy trinh luu tru.
- Thong bao day FCM, nhac qua han khi tat app, dong bo nguoc V6, ban ve nha thau van chua lam. Nguoi nhan mo cong V7/bam Kiem tra loi moi de doc. Khong tu dong goi lai khi het quota.
- Spark Firestore free quota (mot database): 50,000 reads/ngay, 20,000 writes/ngay, 20,000 deletes/ngay, 1 GiB storage, 10 GiB outbound/month. Kiem tra console Firestore -> Usage va Google Cloud usage; han muc khong dam bao du. Khi het quota dich vu co the ngung dap ung. Khong bat Blaze chi de xu ly loi quota truoc khi xem Usage. Neu sau nay bat Blaze, budget alerts KHONG phai hard cap. Vercel co chi phi/goi thuong mai rieng. Nguon: https://firebase.google.com/docs/firestore/pricing va https://firebase.google.com/docs/projects/billing/firebase-pricing-plans.
- Kiem thu: Node mock API 48 ho so cung timestamp, phan trang khong trung, revision, field projection, thu hoi quyen, quy trinh 2 cap; Chromium 360px voi API gia lap: refresh, trang tiep, quay trang dau khi doi revision, an cache khi tu choi. Chua deploy/tao index/firestore that, chua npm install SDK that trong moi truong test, chua test FCM.
- Cap nhat tu V7.0.0: api/company.js, company_core_v7.cjs, company_portal.js, company_bridge.js, company.html, index.html, service-worker.js, package.json; them firebase.json va firestore.indexes.json o thu muc goc. Khuyen dung toan bo ZIP. Khong xoa du lieu V6/Drive.
