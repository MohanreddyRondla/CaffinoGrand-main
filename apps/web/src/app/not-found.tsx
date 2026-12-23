import { CustomerShell } from "@/components/layout/CustomerShell";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { SearchIcon } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <CustomerShell>
      <div className="container-page flex flex-1 items-center justify-center py-16">
        <EmptyState
          className="w-full max-w-lg border-solid"
          icon={<SearchIcon />}
          title="We could not find that page"
          description="The page may have moved, or the dish may no longer be on the menu."
          action={
            <div className="flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/" arrow>Go to home</ButtonLink>
              <ButtonLink href="/menu" variant="outline">See the menu</ButtonLink>
            </div>
          }
        />
      </div>
    </CustomerShell>
  );
}
