# Anime Battle — Shinobi Gacha (MVP)

Game gacha turn-based, art pixel, chạy web. **Next.js 16** (Vercel) + **Supabase** (Postgres + Auth).

## Chạy local

```bash
npm install
npm run dev        # http://localhost:3000
```

Chưa có `.env.local` thì game chạy ở **OFFLINE MOCK**: lưu tiến trình vào localStorage, chơi được ngay.

```bash
npm test           # test battle engine + gacha
npm run typecheck
npm run lint
npm run build
```

## Cấu trúc

```
src/
  game/                  # Logic game thuần TS (không React, không Supabase)
    types.ts
    data/characters.ts   # Roster: chỉ số + bộ skill (basic / skill / ultimate)
    data/stages.ts       # Đội hình địch theo màn
    data/banners.ts      # Banner gacha, gem khởi đầu
    battle/engine.ts     # Battle engine: action gauge theo SPD, seeded RNG, AI
    gacha.ts             # Roll gacha cho offline mode
  lib/
    api/                 # GameApi: supabase-api.ts (online) | local-api.ts (offline mock)
    game-context.tsx     # React context: player, pull(), claimStageClear()
    supabase/client.ts
  components/            # UI pixel dùng chung (Sprite, TopBar, ...)
  app/                   # Các màn: / , /gacha , /roster , /battle
supabase/
  migrations/            # Schema + RLS + RPC (pull_gacha, claim_stage_clear)
  seed.sql               # Catalog: characters, banners, stages
public/sprites/          # Sprite PNG nền trong suốt
scripts/process-sprites.mjs  # Tách nền trắng + trim ảnh nhân vật
```

### Nguyên tắc

- **Server là nguồn tin cậy cho tiền tệ.** Client chỉ được *đọc* dữ liệu của mình (RLS). Mọi thay đổi gem/nhân vật
  đi qua Postgres function `SECURITY DEFINER` (`pull_gacha`, `claim_stage_clear`), nên client không tự cộng gem được.
- **Battle engine là pure function + seeded RNG**, nên có thể chạy lại trên server để xác thực kết quả (chưa làm ở MVP:
  hiện tại thắng trận được tin từ client, nhưng reward chỉ nhận 1 lần mỗi màn).
- Chỉ số/skill nằm trong code; `id` + `rarity` của nhân vật và reward của màn được mirror trong `supabase/seed.sql`.
  **Thêm/sửa nhân vật phải sửa cả 2 chỗ.**

## Kết nối Supabase

1. Tạo project trên [supabase.com](https://supabase.com).
2. **Authentication → Sign In / Providers → bật "Allow anonymous sign-ins"** (người chơi vào chơi luôn dạng guest).
3. Chạy schema + seed — chọn 1 cách:
   - **SQL Editor**: dán lần lượt `supabase/migrations/20261219000000_init.sql` rồi `supabase/seed.sql`, bấm Run.
   - **CLI**: `npx supabase link --project-ref <ref>` → `npx supabase db push` → chạy `seed.sql` trong SQL Editor.
4. Copy `.env.example` → `.env.local`, điền từ **Project Settings → API Keys**:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
5. `npm run dev` — badge OFFLINE MOCK biến mất là đang chạy online.

## Hình nền và icon Home

Vào **/admin → ADMIN · LOBBY**, chọn **Hình nền** hoặc một trong 18 icon ở mục **Vị trí**. Tải ảnh lên hoặc chọn lại ảnh trong thư viện để xem trước. Bấm **Áp dụng** để đổi giao diện. Người chơi thấy ảnh mới khi mở lại Home hoặc tải lại trang.

- Nhận PNG, JPG và WebP tối đa 5 MB. Nền tối đa 4096 px mỗi cạnh, nên dùng ảnh ngang khoảng 2:1 với khoảng trống ở giữa. Icon tối đa 512 px mỗi cạnh, ưu tiên PNG trong suốt.
- Chọn **Mặc định → Áp dụng** để khôi phục. Để xóa ảnh đang dùng, hãy áp dụng một ảnh khác trước. Các file trong thư viện có URL công khai.
- Khi có Supabase, chạy lần lượt `supabase/migrations/20261219010000_admin.sql` (nếu chưa chạy) và `supabase/migrations/20261219020000_lobby.sql` trong SQL Editor. Dùng tài khoản đã có trong `private.admins`. Migration mới tạo bảng `lobby_assets` và bucket `lobby-assets`. Nếu chưa có migration, Home vẫn dùng bộ ảnh mặc định.
- Khi không cấu hình Supabase, chạy `npm run dev` và mở bằng localhost. Thư viện được lưu trong `public/lobby/uploads/`. Bản production offline chỉ đọc thư viện đi kèm khi build.

## Giao diện trận đấu trên PC

- Trên cửa sổ từ 1024 × 560 px, chọn đối thủ bằng cách nhấn nhân vật hoặc thanh HP. Rê chuột hoặc dùng Tab để đọc mô tả kỹ năng. Phím 1, 2, 3 và 4 tương ứng với đánh thường, kỹ năng, tuyệt kỹ và đổi dự bị cùng cột. Nhấn Battle log để mở nhật ký.
- Trong **Admin → Lobby & Battle**, chọn nền riêng cho từng ải, tải lên, xem trước và áp dụng. Dùng ảnh ngang, chừa phần dưới làm mặt sân. Trận mới dùng nền mặc định trong `public/battle/` nếu chưa cấu hình hoặc ảnh lỗi.
- Để lưu nền trận trên Supabase, áp dụng thêm `supabase/migrations/20261219030000_battle_art.sql` sau migration lobby. Tệp này mở rộng danh sách vị trí ảnh và giữ các lựa chọn cũ. Icon kỹ năng dùng sheet 4 cột × 3 hàng `public/battle/skills.webp` theo ánh xạ trong `battle-display.ts`.

## Deploy Vercel

1. Import repo GitHub vào Vercel (framework tự nhận Next.js).
2. Thêm 2 biến môi trường ở trên vào **Settings → Environment Variables**.
3. Deploy.

## Thêm nhân vật

1. Xử lý ảnh: `node scripts/process-sprites.mjs path/to/art.png <id>` → `public/sprites/<id>.png`
2. Thêm kit vào `src/game/data/characters.ts`
3. Thêm dòng vào `characters` và `banner_pool` trong `supabase/seed.sql`, chạy lại seed trên Supabase.

## Lộ trình sau MVP

- Level up / ascension (tiêu tài nguyên), currency thứ 2
- Xác thực battle phía server (replay bằng seed) trước khi trao thưởng
- Liên kết tài khoản guest → email/OAuth (`supabase.auth.linkIdentity`)
- Sprite animation (spritesheet idle/attack/hit), âm thanh, hiệu ứng skill
- Thêm banner theo thời gian, lịch sử gacha
