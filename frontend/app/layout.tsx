import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "OrderFlow AI", description: "AI-assisted order management for small businesses." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
