import type { NextRequest } from "next/server";

export class RequestBodyError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

/**
 * Reads and parses a JSON request body while enforcing a strict streaming byte-size limit
 * to prevent memory exhaustion / oversized payload attacks even when Content-Length is omitted.
 */
export async function readJsonBodyWithLimit(
  req: NextRequest,
  maxBytes: number = 32_768
): Promise<unknown> {
  const contentLength = req.headers.get("content-length");
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new RequestBodyError(
        `Request payload exceeds maximum allowed size (${maxBytes} bytes).`,
        "PAYLOAD_TOO_LARGE",
        413
      );
    }
  }

  let rawText: string;
  if (req.body) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new RequestBodyError(
            `Request payload exceeds maximum allowed size (${maxBytes} bytes).`,
            "PAYLOAD_TOO_LARGE",
            413
          );
        }
        chunks.push(value);
      }
    } catch (err) {
      if (err instanceof RequestBodyError) throw err;
      throw new RequestBodyError("Unable to read request body.", "INVALID_BODY", 400);
    }

    rawText = Buffer.concat(chunks, totalBytes).toString("utf8");
  } else {
    try {
      rawText = await req.text();
    } catch {
      throw new RequestBodyError("Unable to read request body.", "INVALID_BODY", 400);
    }

    if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
      throw new RequestBodyError(
        `Request payload exceeds maximum allowed size (${maxBytes} bytes).`,
        "PAYLOAD_TOO_LARGE",
        413
      );
    }
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new RequestBodyError("Invalid JSON request body.", "INVALID_JSON", 400);
  }
}
