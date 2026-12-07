import { CrmShell } from "@/components/crm/CrmShell";

export const metadata = { title: "Back-office Venio", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <CrmShell>{children}</CrmShell>;
}
