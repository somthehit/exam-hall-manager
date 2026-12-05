import type { Metadata } from "next";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "Exam Hall Management & Auto-Seat Arrangement System",
  description:
    "School & College Exam Hall Management with Block A & B rooms, anti-cheating auto-seat arrangement, Excel/CSV import-export, and A4 printable slips.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        {children}
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  );
}
