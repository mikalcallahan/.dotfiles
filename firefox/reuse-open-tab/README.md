# Reuse Open Tab

Follow a link to an HTTP or HTTPS URL that's already open, and Firefox focuses the existing tab without reloading it. If there's no match, Firefox handles the click normally.

The tab opens the full link you clicked, including its query string and `#fragment`. An exact match takes priority. These related links can also reuse a tab:

- **GitHub:** On `github.com`, a pull request's overview, `/changes`, and `/commits` views share a tab. Individual commits still match exactly.
- **Jira Cloud:** `/browse/KEY-123` and links to comments on that issue share a tab on the same `*.atlassian.net` site. Boards and search pages still match exactly.
- **Confluence Cloud:** Published pages and their heading links share a tab by site and page ID. This covers `/wiki/spaces/SPACE/pages/123/Title` and `/wiki/pages/viewpage.action?pageId=123`, including links copied from the page tree. Editors, version history, version-specific links, short redirect links (`/wiki/x/…`), and access links still match exactly.

The extension handles ordinary links on web pages and new tabs opened by links (including from other apps). It prefers a match in the current window, can focus another window, and keeps Firefox containers and private browsing separate. It leaves clicks handled by the site's own scripts alone and doesn't merge tabs you already have open.

## Load locally

1. Visit `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…** and select `manifest.json` in this folder, or the packaged `../reuse-open-tab.xpi`.
3. To try it, open a page, then follow a link to that exact address from another tab. The first tab should become active with its scroll position and form contents intact.

Tabs you already had open can be matched immediately. To intercept ordinary same-tab clicks **from** a page that was open before installation, reload that page once.

A temporary add-on lasts until Firefox restarts. For a persistent installation in standard Firefox, the XPI needs to be signed by Mozilla; it can be submitted as an **unlisted** add-on. No build step or dependencies are needed.

## Permissions

Tab access is used to find and focus a match. Access to HTTP and HTTPS pages lets the extension detect link clicks and intercept a new tab's initial web request before it loads a duplicate page. Open URLs are used in memory only; the extension has no storage, telemetry, or external service.
