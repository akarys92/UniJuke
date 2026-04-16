import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/queue";

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("id");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const session = await getSession(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Don't expose tokens to the client
  return NextResponse.json({
    id: session.id,
    houseWallet: session.houseWallet,
    createdAt: session.createdAt,
  });
}
