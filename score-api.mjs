export class ScoreRequestError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export async function scoreRequest(action, data, token) {
  const base = window.ROLEPLAY_LLM_CONFIG?.apiBase;
  if (!base) throw new ScoreRequestError("unavailable");
  const headers = {};
  if (data) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(base + "/api/scores/" + action, {
    method: data ? "POST" : "GET",
    headers, body: data && JSON.stringify(data), cache: "no-store",
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok) throw new ScoreRequestError(result?.error ?? "unavailable");
  return result;
}
