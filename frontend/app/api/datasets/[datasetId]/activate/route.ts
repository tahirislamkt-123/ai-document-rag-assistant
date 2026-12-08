import { proxyJson } from "@/lib/server-proxy";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ datasetId: string }> },
) {
  const { datasetId } = await context.params;
  return proxyJson(`datasets/${encodeURIComponent(datasetId)}/activate`, {
    method: "POST",
  });
}
