export const NOTIFY_STORAGE_KEY = "notifyOnTitleUpdate"

export async function readNotifySetting(): Promise<boolean> {
  const result = await chrome.storage.sync.get(NOTIFY_STORAGE_KEY)

  return typeof result[NOTIFY_STORAGE_KEY] === "boolean"
    ? result[NOTIFY_STORAGE_KEY]
    : true
}

export async function writeNotifySetting(value: boolean): Promise<void> {
  await chrome.storage.sync.set({ [NOTIFY_STORAGE_KEY]: value })
}
