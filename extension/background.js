// Toolbar button. On reFresh's Ocado list it hands the list to an Ocado tab;
// on an Ocado tab it brings back the last list; anywhere else it opens the list.
const OCADO = "https://www.ocado.com";
// The one place the reFresh address is set is the manifest.
const REFRESH = chrome.runtime
  .getManifest()
  .host_permissions.map((p) => p.replace(/\/\*$/, ""))
  .find((origin) => origin !== OCADO);
// Long enough to log in and look around, short enough not to order last week's list.
const LIST_LASTS_MS = 2 * 60 * 60 * 1000;

/** Runs inside the reFresh page. */
function readOrder() {
  return document.querySelector("[data-ocado-order]")?.getAttribute("data-ocado-order") ?? null;
}

function parseOrder(json) {
  try {
    const items = JSON.parse(json);
    const valid = (i) =>
      typeof i?.name === "string" && /^\d{5,}$/.test(i.sku) && Number.isInteger(i.packs) && i.packs >= 1;
    return Array.isArray(items) && items.every(valid)
      ? items.map(({ sku, name, packs }) => ({ sku, name, packs }))
      : null;
  } catch {
    return null;
  }
}

async function showPanel(tabId, content) {
  const target = { tabId };
  await chrome.scripting.executeScript({ target, files: ["basket.js", "panel.js"] });
  await chrome.scripting.executeScript({ target, func: (c) => globalThis.refreshOcadoPanel(c), args: [content] });
}

function waitUntilLoaded(tabId) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    const onUpdated = (id, change) => {
      if (id === tabId && change.status === "complete") finish();
    };
    const timer = setTimeout(finish, 20_000);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((tab) => tab.status === "complete" && finish(), finish);
  });
}

async function openOcadoTab() {
  const [open] = await chrome.tabs.query({ url: `${OCADO}/*`, currentWindow: true });
  const tab = open
    ? await chrome.tabs.update(open.id, { active: true })
    : await chrome.tabs.create({ url: `${OCADO}/` });
  const id = open?.id ?? tab.id;
  await waitUntilLoaded(id);
  return id;
}

async function sendList(tab) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readOrder });
  const items = frame?.result == null ? null : parseOrder(frame.result);
  if (!items) return showPanel(tab.id, { message: "Couldn't read the list on this page. Reload it and try again." });
  if (items.length === 0) return showPanel(tab.id, { message: "Nothing is ticked on this list." });

  await chrome.storage.session.set({ list: { items, readAt: Date.now() } });
  const ocadoTab = await openOcadoTab();
  try {
    await showPanel(ocadoTab, { items });
  } catch {
    // Safari until the person allows ocado.com. Clicking the button on the
    // Ocado tab itself both asks for that and carries on from the saved list.
    await chrome.action.setBadgeText({ tabId: ocadoTab, text: "!" });
    await chrome.action.setTitle({ tabId: ocadoTab, title: "Click to show your reFresh list here" });
  }
}

async function resumeOnOcado(tab) {
  await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  const { list } = await chrome.storage.session.get("list");
  const isFresh = list && Date.now() - list.readAt < LIST_LASTS_MS;
  await showPanel(
    tab.id,
    isFresh
      ? { items: list.items }
      : { message: "Open this week's Ocado list in reFresh, then click the toolbar button there." },
  );
}

chrome.action.onClicked.addListener(async (tab) => {
  try {
    const url = tab.url ? new URL(tab.url) : null;
    if (url?.origin === OCADO) await resumeOnOcado(tab);
    else if (url?.origin === REFRESH && url.pathname === "/plan/ocado") await sendList(tab);
    else await chrome.tabs.create({ url: `${REFRESH}/plan/ocado` });
  } catch (error) {
    console.error(error);
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" }).catch(() => {});
  }
});
