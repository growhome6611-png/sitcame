SITECAM V9.0.8 - Toi uu toc do, giu giao dien V9.0.7

1. PDF: kiem tra quyen va doc ung vien cache song song, chi su dung sau khi kiem tra quyen; nap thu vien PDF song song voi tai du lieu. Tai toi da hai khoi 2 MiB moi dot, kiem tra offset va kich thuoc, dung khi doi cong trinh, khong luu PDF thieu. Doc cache co gioi han 3.5 giay; cache ghi van giu quy trinh cu.
2. Anh ghim: cache RAM LRU toi da 24 muc va uoc tinh 24 MiB cho chuoi base64; uu tien muc vua xem. Khong thay doi anh goc, du lieu offline hay quyen. Chan anh tra ve muon khi version ghim da thay doi. Khong doc truoc tat ca anh, de tiet kiem Firebase.
3. Mat bang: bo cap nhat lai danh sach nha thau khi snapshot khong thay doi noi dung ghim/bo loc. Khong thay doi zoom, hinh dang ghim hay thao tac cam ung.
4. Bao cao: bat dau hai yeu cau chi tiet song song voi lap mat bang/thong ke va nap thu vien. Van doc lai tu may chu, doi chieu version va quyen, giu bo cuc cu va chat luong. Khong doi quy trinh offline-first, Firebase rules, env, danh tinh, API writes, hay co che xoa mem.

Kiem thu: node test_v908_perf.mjs; node test_v907_catalog.cjs; python test_v908_boot.py; python test_v908_report.py; python test_v907_keyboard.py. Mock/Chromium, khong phai Firebase/Drive/Vercel that. Chua do toc do tren dien thoai. 2 request PDF song song co the tang tai tuc thoi; neu cham hon tren mang yeu, can do lai. Khong cam ket muc tang toc cu the.

Cap nhat: backup main, upload tat ca file trong PATCH (giu api/), preview v8-internal, Ready, test Winner/Growin bang cong trinh thu nghiem, PR sang main, Production Ready. Kiem tra phien ban 9.0.8. Khong xoa du lieu trinh duyet. Kiem tra hang cho truoc khi chuyen phien ban. Neu co loi, rollback deployment cu; khong xoa Firebase.
