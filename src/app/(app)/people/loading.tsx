import { PageSkeleton } from "@/components/shell/page-skeleton";

// Shown instantly when navigating here while the page's data loads.
export default function Loading() {
  return <PageSkeleton />;
}
