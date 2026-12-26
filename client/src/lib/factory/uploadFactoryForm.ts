/** Posts a multipart form (a picture and its fields); refusals carry the server's reason. */
export async function uploadFactoryForm(url: string, body: FormData, fallbackMessage: string) {
  const res = await fetch(url, { method: "POST", body, credentials: "include" });
  if (!res.ok) throw new Error((await res.json()).message || fallbackMessage);
  return res.json();
}
