import { proxyDatasetCalculation } from "@/lib/server-proxy";

export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  context: { params: Promise<{ datasetId: string }> },
) {
  return context.params.then(({ datasetId }) =>
    proxyDatasetCalculation(request, datasetId),
  );
}
