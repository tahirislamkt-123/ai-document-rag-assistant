import { proxyDatasetReplace, proxyJson } from "@/lib/server-proxy";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ datasetId: string }> },
) {
  const { datasetId } = await context.params;
  return proxyJson(`datasets/${encodeURIComponent(datasetId)}`, {
    method: "DELETE",
  });
}

export function PUT(
  request: Request,
  context: { params: Promise<{ datasetId: string }> },
) {
  return context.params.then(({ datasetId }) =>
    proxyDatasetReplace(request, datasetId),
  );
}
