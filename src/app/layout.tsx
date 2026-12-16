import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Program chat bot",
  description: "Chat bot for program enquiries and learner support",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <p>
          <strong>This demo is open to everyone.</strong> Anyone with the link
          can read every chat, lead and ticket, so please don&apos;t enter real
          personal details.
        </p>
        {children}
      </body>
    </html>
  );
}
