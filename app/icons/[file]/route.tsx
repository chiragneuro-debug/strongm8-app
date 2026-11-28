import { brandIcon } from "@/lib/brand-icon";

export const runtime = "edge";

// Serves /icons/192.png and /icons/512.png for the install manifest.
export function GET(_req: Request, { params }: { params: { file: string } }) {
  const size = parseInt(params.file, 10);
  if (size !== 192 && size !== 512) {
    return new Response("Not found", { status: 404 });
  }
  return brandIcon(size);
}
