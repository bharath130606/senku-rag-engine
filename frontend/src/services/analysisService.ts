import type { AnalysisRequest, AnalysisResponse } from "../types/analysis";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

// Only messages authored here may be displayed as request errors.
export class AnalysisRequestError extends Error {}

export async function analyzeStudent(
  request: AnalysisRequest,
  signal?: AbortSignal,
): Promise<AnalysisResponse> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}/api/v1/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch {
    throw new AnalysisRequestError("Couldn’t reach Arizon. Check your connection, then retry.");
  }

  if (!response.ok) {
    if (response.status === 400 || response.status === 422) {
      throw new AnalysisRequestError(
        "Arizon couldn’t accept this profile. Review your skills and target, then retry.",
      );
    }
    throw new AnalysisRequestError(
      "Arizon couldn’t complete this analysis. Please retry in a moment.",
    );
  }
  return (await response.json()) as AnalysisResponse;
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}
