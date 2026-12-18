import { AdminScreen } from "./admin-screen";

export default function AdminPage() {
  if (process.env.NODE_ENV !== "development") {
    return (
      <div className="pixel-panel p-6 max-w-xl mx-auto text-center">
        Trang admin chỉ dùng khi chạy game ở máy của bạn (npm run dev).
      </div>
    );
  }
  return <AdminScreen />;
}
