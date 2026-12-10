import { PublicProfilePage } from "@/components/PublicProfilePage";

export const dynamic = "force-dynamic";

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PublicProfilePage profileId={id} />;
}
