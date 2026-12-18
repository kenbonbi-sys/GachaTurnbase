# Hướng dẫn cho Claude: TurnbaseRPG

Repo GitHub: https://github.com/kenbonbi-sys/GachaTurnbase (nhánh `main`)

## Tự động cập nhật lên GitHub (người dùng đã cho phép, chỉ áp dụng cho repo này)
Sau **mỗi lần sửa code xong và chạy ổn**:
1. `git add` các file vừa sửa (không thêm `.env`, `.env.local`, `node_modules`, `.next`).
2. `git commit` với tin nhắn ngắn bằng tiếng Việt, nói rõ đã đổi gì.
3. `git push origin main`.
4. Báo cho người dùng một câu: đã commit gì và đã đẩy lên GitHub chưa.

Lưu ý:
- Git ở máy này cần có Git trong PATH: `$env:PATH = "D:\Apps\Code\Git\cmd;" + $env:PATH`.
- Nếu push lỗi (chưa đăng nhập, bị từ chối...) thì dừng, báo lỗi, không tự đổi cách đăng nhập hay ép đẩy (`--force`).
- Không bao giờ đưa mật khẩu, API key, token vào code hay vào commit.
- Việc nhỏ như đổi màu, sửa chữ cũng tính là một lần sửa.

## Chạy thử
Node.js ở `D:\Apps\Code\nodejs`. Chạy: `$env:PATH = "D:\Apps\Code\nodejs;" + $env:PATH; npm run dev` rồi mở http://localhost:3000.
