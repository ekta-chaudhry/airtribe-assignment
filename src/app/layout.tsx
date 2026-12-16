import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Program chat bot",
  description: "Chat bot for program enquiries and learner support",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
