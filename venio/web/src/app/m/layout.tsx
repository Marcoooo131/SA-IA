import { MobileShell } from "@/components/mobile/MobileShell";

export const metadata = { title: "Veanio", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MobileShell>{children}</MobileShell>;
}
