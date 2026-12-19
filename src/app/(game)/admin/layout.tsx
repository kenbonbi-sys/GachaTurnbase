import { AdminTabs } from "./catalog/admin-tabs";

// Tabs shared by every admin page: the existing lobby/stats page, characters and banner.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="space-y-6">
      <AdminTabs />
      {children}
    </div>
  );
}
