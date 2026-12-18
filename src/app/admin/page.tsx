import { AdminScreen } from "./admin-screen";
import { OnlineAdmin } from "./online-admin";

const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

export default function AdminPage() {
  // Online game: admins sign in and edit the database (works on the deployed site too).
  if (supabaseConfigured) return <OnlineAdmin />;
  // Offline game: edit the project files, only while running `npm run dev`.
  if (process.env.NODE_ENV === "development") return <AdminScreen />;
  return (
    <div className="pixel-panel p-6 max-w-xl mx-auto text-center">
      Trang admin cần Supabase, hoặc chạy game ở máy của bạn (npm run dev).
    </div>
  );
}
