import { proxyDatasetImport, proxyJson } from "@/lib/server-proxy";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const query = new URL(request.url).searchParams.toString();
  return proxyJson(`datasets${query ? `?${query}` : ""}`);
}

export function POST(request: Request) {
  return proxyDatasetImport(request);
}
