import { ZenquantaLogo } from '@/components/icons'

export function LoadingScreen() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-background">
      <div role="status" className="animate-arrive flex flex-col items-center gap-4">
        <ZenquantaLogo className="size-9 rounded-lg opacity-90" />
        <p className="text-shimmer text-[13px]">Restoring your workspace</p>
      </div>
    </div>
  )
}
