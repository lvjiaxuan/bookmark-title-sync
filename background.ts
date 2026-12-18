import { readNotifySetting } from "~lib/settings"

const ICON_URL = chrome.runtime.getURL(
  chrome.runtime.getManifest().icons?.["128"] ?? ""
)
const TITLE_DEBOUNCE_MS = 500
const TITLE_CHANGE_WINDOW_MS = 2000

const queuedTabs = new Map<number, Promise<void>>()
const pendingTitleUpdates = new Map<number, PendingTitleUpdate>()
const unstableTabs = new Set<number>()

type PageUpdate = {
  tabId: number
  url: string
  title: string
}

type PendingTitleUpdate = {
  burstStartedAt: number
  timer: ReturnType<typeof setTimeout>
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

function queueTabUpdate(update: PageUpdate) {
  const { tabId } = update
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

function clearPendingTitleUpdate(tabId: number) {
  const pending = pendingTitleUpdates.get(tabId)
  if (!pending) return

  clearTimeout(pending.timer)
  pendingTitleUpdates.delete(tabId)
}

function resetTabTitleState(tabId: number) {
  clearPendingTitleUpdate(tabId)
  unstableTabs.delete(tabId)
}

function abandonTabTitleUpdates(tabId: number) {
  clearPendingTitleUpdate(tabId)
  unstableTabs.add(tabId)
}

function scheduleTabUpdate(tab: chrome.tabs.Tab) {
  if (tab.id === undefined || !tab.url || !tab.title) return

  const tabId = tab.id
  if (unstableTabs.has(tabId)) return

  const now = Date.now()
  const pending = pendingTitleUpdates.get(tabId)

  if (pending) {
    if (now - pending.burstStartedAt >= TITLE_CHANGE_WINDOW_MS) {
      abandonTabTitleUpdates(tabId)
      return
    }
    clearTimeout(pending.timer)
  }

  const burstStartedAt = pending?.burstStartedAt ?? now
  const update = { tabId, url: tab.url, title: tab.title }

  const timer = setTimeout(() => {
    pendingTitleUpdates.delete(tabId)
    if (Date.now() - burstStartedAt >= TITLE_CHANGE_WINDOW_MS) {
      unstableTabs.add(tabId)
      return
    }
    queueTabUpdate(update)
  }, TITLE_DEBOUNCE_MS)

  pendingTitleUpdates.set(tabId, { burstStartedAt, timer })
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "loading" || changeInfo.url !== undefined) {
    resetTabTitleState(tabId)
  }

  if (changeInfo.title === undefined && changeInfo.status !== "complete") return
  scheduleTabUpdate(tab)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  resetTabTitleState(tabId)
})