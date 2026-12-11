const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const script = readFileSync(path.join(__dirname, "../tab-key.js"), "utf8");
const tabKey = vm.runInNewContext(`${script}\ntabReuseKey`, { URL });
const site = "https://example.atlassian.net";
const otherSite = "https://another.atlassian.net";

test("Jira comments share the ticket tab only on the same site", () => {
  const ticket = `${site}/browse/QA-12`;
  assert.equal(tabKey(`${ticket}?focusedCommentId=42#comment-42`), tabKey(ticket));
  assert.notEqual(tabKey(`${otherSite}/browse/QA-12`), tabKey(ticket));
  assert.notEqual(tabKey(`${ticket}3`), tabKey(ticket));
  assert.notEqual(tabKey(`${site}/issues/?jql=key%3DQA-12`), tabKey(ticket));
});

test("Confluence headings and published-page permalinks share the page tab", () => {
  const wiki = `${site}/wiki`;
  const page = tabKey(`${wiki}/spaces/QA/pages/123/Initial+Title`);
  assert.equal(tabKey(`${wiki}/spaces/QA/pages/123/New+Title?atlOrigin=share#Setup`), page);
  assert.equal(tabKey(`${wiki}/spaces/QA/pages/123/Title?src=contextnavpagetreemode#Setup`), page);
  assert.equal(tabKey(`${wiki}/pages/viewpage.action?pageId=123#Review`), page);
  assert.notEqual(tabKey(`${otherSite}/wiki/spaces/QA/pages/123`), page);
  assert.notEqual(tabKey(`${wiki}/spaces/QA/pages/124`), page);
});

test("edit, history, access, and ambiguous Confluence links stay exact", () => {
  for (const route of [
    "spaces/QA/pages/edit-v2/123#Setup",
    "pages/viewpreviousversions.action?pageId=123",
    "spaces/QA/pages/123/Title?pageVersion=3#Setup",
    "spaces/QA/pages/123/Title?src=contextnavpagetreemode&pageVersion=3",
    "pages/viewpage.action?pageId=123&pageVersion=3",
    "pages/viewpage.action?pageId=123&pageId=456",
    "access-link/123/example-token#Setup",
  ]) {
    const url = `${site}/wiki/${route}`;
    assert.equal(tabKey(url), url);
  }
});
