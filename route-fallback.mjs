/** Recognized aliases only. Unknown URLs remain on the recovery page. */
const routes = new Map([
  ["/poe", "/poetry/"],
  ["/poet", "/poetry/"],
  ["/poetr", "/poetry/"],
  ["/poetry", "/poetry/"],
  ["/poerty", "/poetry/"],
  ["/poem", "/poetry/"],
  ["/poems", "/poetry/"],
  ["/poetry-archive", "/poetry/"],
  ["/arcade", "/Renzy-Arcade/"],
  ["/renzyarcade", "/Renzy-Arcade/"],
  ["/renzy-arcade", "/Renzy-Arcade/"]
]);

export function fallbackDestination(url) {
  let path;
  try {
    path = decodeURIComponent(url.pathname)
      .replace(/\/+$/, "")
      .toLowerCase();
  } catch {
    return null;
  }

  const destination = routes.get(path);
  if (!destination || destination === url.pathname) return null;

  return destination + url.search + url.hash;
}

if (typeof window !== "undefined") {
  const destination = fallbackDestination(new URL(window.location.href));
  if (destination) {
    window.location.replace(destination);
  }
}
