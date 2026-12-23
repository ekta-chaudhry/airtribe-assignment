type Answer<T> =
  | { data: T; error: null; code: null }
  | { data: null; error: string; code: string | null };

/** Calls one of our endpoints. An error comes back in words for the page. */
export async function callApi<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    return response.ok
      ? { data, error: null, code: null }
      : { data: null, error: data.error.message, code: data.error.code };
  } catch {
    return {
      data: null,
      error: "Something went wrong on our side, or you're offline. Try again.",
      code: null,
    };
  }
}
