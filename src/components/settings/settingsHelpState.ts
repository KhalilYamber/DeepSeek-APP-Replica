import { create } from 'zustand'

/** 四个问号对应的科普主题 */
export type SettingsHelpTopic = 'thinking' | 'sampling' | 'temperature' | 'topP'

type SettingsHelpState = {
  topic: SettingsHelpTopic | null
  open: (topic: SettingsHelpTopic) => void
  close: () => void
}

export const useSettingsHelp = create<SettingsHelpState>((set) => ({
  topic: null,
  open: (topic) => set({ topic }),
  close: () => set({ topic: null }),
}))

export const openSettingsHelp = (topic: SettingsHelpTopic) => useSettingsHelp.getState().open(topic)
export const closeSettingsHelp = () => useSettingsHelp.getState().close()
