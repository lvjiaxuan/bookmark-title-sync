import { readNotifySetting } from "~lib/settings"

const ICON_URL = chrome.runtime.getURL(
  chrome.runtime.getManifest().icons?.["128"] ?? ""
)
const queuedTabs = new Map<number, Promise<void>>()

type PageUpdate = {
  tabId: number
  url: string
  title: string
}

async function syncBookmarkTitles({ tabId, url, title }: PageUpdate) {
  if (!url || !title) return

  const bookmarks = (await chrome.bookmarks.search({ url })).filter(
    (bookmark) => bookmark.url === url && typeof bookmark.title === "string"
  )
  if (!bookmarks.length) return

  const previousTitle = bookmarks[0]!.title
  const changed = bookmarks.filter((bookmark) => bookmark.title !== title)
  if (!changed.length) return

  for (const bookmark of changed) {
    await chrome.bookmarks.update(bookmark.id, { title })
  }

  if (await readNotifySetting()) {
    await chrome.notifications.create(`title-sync-${tabId}-${Date.now()}`, {
      type: "basic",
      iconUrl: ICON_URL,
      title: "书签标题已同步",
      message: `已从“${previousTitle}”更新为“${title}”`,
      requireInteraction: true
    })
  }
}

function queueTabUpdate(tab: chrome.tabs.Tab) {
  if (tab.id === undefined || !tab.url || !tab.title) return

  const tabId = tab.id
  const update = { tabId, url: tab.url, title: tab.title }
  const previous = queuedTabs.get(tabId) ?? Promise.resolve()
  const current = previous
    .catch(() => {})
    .then(() => syncBookmarkTitles(update))
    .catch((error) => console.error("书签标题同步失败", error))
    .finally(() => {
      if (queuedTabs.get(tabId) === current) queuedTabs.delete(tabId)
    })

  queuedTabs.set(tabId, current)
}

chrome.tabs.onUpdated.addListener((_, changeInfo, tab) => {
  if (changeInfo.title === undefined && changeInfo.status !== "complete") return
  queueTabUpdate(tab)
})
