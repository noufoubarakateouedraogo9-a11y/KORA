import type { Metadata } from "next";
import { AdminPage } from "@/components/AdminPage";

export const dynamic = "force-dynamic";

// Espace ouvert sans code : on évite au moins son indexation par les moteurs de recherche.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <AdminPage />;
}
