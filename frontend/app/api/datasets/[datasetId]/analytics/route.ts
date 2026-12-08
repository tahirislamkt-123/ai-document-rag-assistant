import { proxyJson } from "@/lib/server-proxy";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ datasetId: string }> },
) {
  const { datasetId } = await context.params;
  const query = new URL(request.url).searchParams.toString();
  return proxyJson(
    `datasets/${encodeURIComponent(datasetId)}/analytics${query ? `?${query}` : ""}`,
  );
}
