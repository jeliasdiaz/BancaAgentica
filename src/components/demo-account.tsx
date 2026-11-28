import { CreateSandbox } from "@/components/create-sandbox";

/**
 * On the shared demo account only its owner decides (PR #75), so the pages that change things
 * show this to everyone else: why, and the button for a sandbox of their own.
 */
export function OwnDemoNotice({ why }: { why: string }) {
  return (
    <div className="mt-6 rounded-2xl border border-wait/30 bg-wait-tint px-4 py-4">
      <p className="text-[15px] leading-6 text-ink">Estás en la cuenta de demo compartida, solo lectura. {why}</p>
      <CreateSandbox />
    </div>
  );
}
