// Used by both the link-click handler and Firefox's new-tab request handler.
function tabReuseKey(url) {
  const pull = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:\/(?:changes|commits))?\/?(?:[?#].*)?$/.exec(url);
  if (pull) {
    const [, repository, number] = pull;
    return `https://github.com/${repository.toLowerCase()}/pull/${number}`;
  }

  if (!/^https:\/\/[a-z0-9-]+\.atlassian\.net\//.test(url)) return url;
  const { origin, pathname, searchParams } = new URL(url);
  const issue = /^\/browse\/([a-z][a-z0-9_]*-\d+)\/?$/i.exec(pathname);
  if (issue) return `${origin}/browse/${issue[1].toUpperCase()}`;

  // Only published page views qualify. Preserve edit, version, and other
  // special views even when they refer to the same numeric page ID.
  let pageId = /^\/wiki\/spaces\/[^/]+\/pages\/(\d+)(?:\/[^/]+)?\/?$/.exec(pathname)?.[1];
  if (pathname === "/wiki/pages/viewpage.action" && searchParams.getAll("pageId").length === 1) {
    pageId = searchParams.get("pageId");
    searchParams.delete("pageId");
  }
  searchParams.delete("atlOrigin"); // Added to copied share links.
  searchParams.delete("src", "contextnavpagetreemode"); // Added by the page tree.
  if (/^\d+$/.test(pageId) && searchParams.size === 0) {
    return `${origin}/wiki/pages/viewpage.action?pageId=${pageId}`;
  }
  return url;
}
