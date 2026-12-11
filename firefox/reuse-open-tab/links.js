let openTabKeys = new Set();

function connect() {
  const port = browser.runtime.connect({ name: "open-links" });
  port.onMessage.addListener(keys => { openTabKeys = new Set(keys); });
  window.addEventListener("pagehide", () => {
    port.disconnect();
    openTabKeys.clear();
  }, { once: true });
}
connect();
window.addEventListener("pageshow", event => { if (event.persisted) connect(); });

window.addEventListener("click", async event => {
  if (!event.isTrusted || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
  if (!link || !link.hasAttribute("href") || link.hasAttribute("download")) return;
  const target = link.target || document.querySelector("base[target]")?.target;
  if (target && !["_self", "_top", "_parent"].includes(target.toLowerCase())) return;
  const url = link.href;
  if (url === location.href || !openTabKeys.has(tabReuseKey(url))) return;

  event.preventDefault();
  const focused = await browser.runtime.sendMessage({ follow: url }).catch(() => false);
  if (!focused) {
    // The matching tab closed or navigated. Let Firefox follow the original
    // URL with the link's referrer policy, without firing its handlers twice.
    const fallback = document.createElement("a");
    fallback.href = url;
    fallback.target = "_self";
    fallback.rel = link.rel;
    fallback.referrerPolicy = link.referrerPolicy;
    fallback.click();
  }
});
