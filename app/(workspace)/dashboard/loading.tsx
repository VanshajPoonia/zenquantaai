import { Skeleton } from '@/components/ui/skeleton'

// Shown at once while the page's data loads, in the same layout as the page.
export default function DashboardLoading() {
  return (
    <main
      className="bg-background px-4 py-8 sm:px-6 lg:px-10"
      role="status"
      aria-label="Loading usage and plan"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-8">
        <div className="rounded-3xl border border-border/70 bg-card/60 p-6">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-8 w-72 max-w-full" />
          <Skeleton className="mt-4 h-4 w-full max-w-xl" />
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-3xl" />
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          <Skeleton className="h-52 rounded-3xl" />
          <Skeleton className="h-52 rounded-3xl" />
        </div>

        <Skeleton className="h-80 rounded-3xl" />
      </div>
    </main>
  )
}
