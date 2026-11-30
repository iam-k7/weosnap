import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Rounded geometric sans: matches the soft round strokes of the mark, reads well at small UI sizes.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "WeoSnap",
  description: "Edit and create photos with your voice.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the script below may add .dark before React hydrates.
    <html lang="en" className={`${jakarta.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint to avoid a white flash. Default is light. */}
        <script>{`try{if(localStorage.theme==="dark")document.documentElement.classList.add("dark")}catch(e){}`}</script>
      </head>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
