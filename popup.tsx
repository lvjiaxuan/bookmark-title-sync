import { useEffect, useState } from "react"

import { readNotifySetting, writeNotifySetting } from "~lib/settings"

import "./popup.css"

function IndexPopup() {
  const [notify, setNotify] = useState(true)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    readNotifySetting()
      .then((value) => {
        if (active) setNotify(value)
      })
      .catch((error) => console.error("读取通知设置失败", error))
      .finally(() => {
        if (active) setReady(true)
      })

    return () => {
      active = false
    }
  }, [])

  async function handleChange(nextValue: boolean) {
    setNotify(nextValue)
    try {
      await writeNotifySetting(nextValue)
    } catch (error) {
      console.error("保存通知设置失败", error)
    }
  }

  return (
    <main className="popup">
      <label className="setting">
        <span className="setting-label">标题更新时通知</span>
        <input
          role="switch"
          type="checkbox"
          aria-label="标题更新时通知"
          aria-checked={notify}
          checked={notify}
          disabled={!ready}
          onChange={(event) => handleChange(event.target.checked)}
        />
        <span className="switch-track" aria-hidden="true" />
      </label>
    </main>
  )
}

export default IndexPopup
