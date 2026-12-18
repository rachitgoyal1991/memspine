/** Mirror of `slugify` in src-tauri/src/vault.rs, used only to preview the id. The backend is authoritative. */
export function slugify(title: string): string {
  const dashed = title
    .replace(/[A-Z]/g, (c) => c.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "");
  return dashed.replace(/-+$/, "").slice(0, 48).replace(/-+$/, "");
}

export function previewId(title: string): string {
  const slug = slugify(title);
  return slug ? `${slug}-v1` : "";
}

export function parseRepos(input: string): string[] {
  return input
    .split(/[,\s]+/)
    .map((r) => r.trim())
    .filter(Boolean);
}
