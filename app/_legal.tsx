import type { ReactNode } from "react";

export const pageStyle = {
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  maxWidth: "40rem",
  margin: "0 auto",
  padding: "2rem 1.25rem 4rem",
  lineHeight: 1.6,
  color: "#1c1c1e",
} as const;

/** Set SPOTZ_SUPPORT_EMAIL in Vercel to show a contact address. */
export function contact(): ReactNode {
  const email = process.env.SPOTZ_SUPPORT_EMAIL;
  return email ? <a href={`mailto:${email}`}>{email}</a> : "the Send Beta Feedback button in TestFlight";
}
