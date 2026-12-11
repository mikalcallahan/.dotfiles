// Only a tab's first navigation is eligible for closing. Never close the
// source of an ordinary link or reuse a tab across browsing contexts.
// A null entry becomes a request ID while we check the tab's first GET.
const freshTabs = new Map();
const pages = new Set();

function sameContext(a, b) {
  return a.incognito === b.incognito && a.cookieStoreId != null && a.cookieStoreId === b.cookieStoreId;
}

function isEmptyDestination(tab) {
  return !tab.pinned && (!tab.url || tab.url === "about:blank");
}

function candidates(tabs, source) {
  return tabs.filter(tab => tab.id !== source.id && !tab.hidden &&
    !freshTabs.has(tab.id) && sameContext(tab, source) && /^https?:\/\//.test(tab.url));
}

async function focusMatch(source, url) {
  const key = tabReuseKey(url);
  // Firefox still reports the previous URL while waiting for response headers.
  // Only navigate a related tab if it is not already going somewhere.
  const canReuse = tab => tab.url === url || (tab.status === "complete" && tabReuseKey(tab.url) === key);
  const tabs = await browser.tabs.query({});
  const matches = candidates(tabs, source).filter(canReuse);
  const local = matches.filter(tab => tab.windowId === source.windowId);
  const target = local.find(tab => tab.url === url) ?? matches.find(tab => tab.url === url) ?? local[0] ?? matches[0];
  if (!target || !canReuse(await browser.tabs.get(target.id))) return false;
  const focused = await browser.tabs.update(target.id, { active: true });
  if (!canReuse(focused)) {
    // Activation raced a navigation. Restore focus so the native link fallback
    // is visible, unless another tab has since taken focus.
    const previous = tabs.find(tab => tab.windowId === focused.windowId && tab.active);
    if (previous && previous.id !== focused.id && (await browser.tabs.get(focused.id)).active) {
      await browser.tabs.update(previous.id, { active: true });
    }
    return false;
  }
  if (focused.url !== url) await browser.tabs.update(target.id, { url });
  if (target.windowId !== source.windowId) {
    await browser.windows.update(target.windowId, { focused: true });
  }
  return true;
}

// A content script must decide synchronously whether to prevent a click.
// Send the matching keys, then recheck the live tabs before focusing.
let revision = 0;
async function refreshPages() {
  const current = ++revision;
  if (!pages.size) return;
  const tabs = await browser.tabs.query({});
  if (current !== revision) return;
  for (const port of pages) {
    port.postMessage(candidates(tabs, port.sender.tab).map(tab => tabReuseKey(tab.url)));
  }
}

browser.runtime.onConnect.addListener(port => {
  if (port.name !== "open-links" || !port.sender.tab) return;
  pages.add(port);
  port.onDisconnect.addListener(() => pages.delete(port));
  refreshPages();
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.tab && typeof message.follow === "string") {
    return focusMatch(sender.tab, message.follow).catch(() => false);
  }
});

browser.tabs.onCreated.addListener(tab => {
  if (tab.discarded || !isEmptyDestination(tab)) return;
  freshTabs.set(tab.id, null);
  // A blank tab left open by its owner is no longer a disposable link target.
  setTimeout(() => freshTabs.delete(tab.id), 3000);
});
browser.tabs.onRemoved.addListener(id => {
  freshTabs.delete(id);
  refreshPages();
});
browser.tabs.onUpdated.addListener((id, change) => {
  if (change.url && change.url !== "about:blank") freshTabs.delete(id);
  refreshPages();
}, { properties: ["url", "hidden"] });

// Firefox creates a destination tab for external links, Cmd-clicks, and
// "Open Link in New Tab". Stop its first GET before the duplicate page loads.
browser.webRequest.onBeforeRequest.addListener(async request => {
  const { tabId, requestId } = request;
  if (!freshTabs.has(tabId)) return;
  if (freshTabs.get(tabId) !== null || request.method !== "GET") {
    freshTabs.delete(tabId);
    return;
  }
  freshTabs.set(tabId, requestId);
  try {
    const source = await browser.tabs.get(tabId);
    if (!isEmptyDestination(source)) return;
    if (!await focusMatch(source, request.url)) return;
    const current = await browser.tabs.get(tabId);
    if (freshTabs.get(tabId) !== requestId || !isEmptyDestination(current)) return;
    await browser.tabs.remove(tabId);
    return { cancel: true };
  } catch {
    // Either tab can disappear while Firefox is resolving the request.
    return;
  } finally {
    freshTabs.delete(tabId);
  }
}, { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] }, ["blocking"]);
