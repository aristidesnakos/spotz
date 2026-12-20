import type { ReactNode } from "react";
// The backend is API-only; this layout exists because Next.js requires one.
export const metadata = { title: "Spotz API" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
