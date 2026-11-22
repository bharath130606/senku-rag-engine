
import type {
  AnalysisRequest,
  AnalysisResponse,
} from "../types/analysis";

// Read the backend URL from frontend/.env
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

/**
 * Sends a student profile to the SENKU FastAPI backend
 * and returns the complete skill-gap analysis.
 */
export async function analyzeStudent(
  request: AnalysisRequest,
): Promise<AnalysisResponse> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}/api/v1/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error(
      "Unable to connect to SENKU API. Check that the backend is running.",
    );
  }

  if (!response.ok) {
    let errorMessage = `Analysis request failed (HTTP ${response.status}).`;

    try {
      const errorData: { detail?: unknown } = await response.json();

      if (typeof errorData.detail === "string") {
        errorMessage = errorData.detail;
      } else if (errorData.detail !== undefined) {
        errorMessage = JSON.stringify(errorData.detail);
      }
    } catch {
      // Keep the default HTTP error message if the response isn't JSON.
    }

    throw new Error(errorMessage);
  }

  return (await response.json()) as AnalysisResponse;
}

/**
 * Checks whether the SENKU backend is reachable.
 */
export async function checkApiHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}
		