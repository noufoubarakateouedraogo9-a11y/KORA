import { Suspense } from "react";
import { MessagesPage } from "@/components/MessagesPage";
import { Spinner } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="standard-page">
          <div className="loading-block">
            <Spinner />
          </div>
        </div>
      }
    >
      <MessagesPage />
    </Suspense>
  );
}
