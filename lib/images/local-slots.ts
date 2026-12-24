import "server-only";

import fs from "node:fs";
import path from "node:path";

/**
 * Checks whether a local public image path (e.g. "/images/gigs/share-brief.jpg")
 * exists on disk under `public/`. Keeps pages free of broken 404 image tags
 * until the local photograph is dropped into `public/images/`.
 */
export function localPublicImageExists(publicSrc: string): boolean {
  if (!publicSrc.startsWith("/images/")) return false;
  const relative = publicSrc.replace(/^\/+/, "");
  const fullPath = path.join(process.cwd(), "public", relative);
  return fs.existsSync(fullPath);
}
