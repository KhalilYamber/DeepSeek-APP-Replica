import { Camera, type GalleryPhoto } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'
import { photoFileName } from './photoName.js'

/** 取消相册：插件有时返回空列表，有时抛一个消息里带 cancel 的错误，两种都当没选 */
const isCancelled = (message: string) => /cancel/i.test(message)

const readPhoto = async (photo: GalleryPhoto, index: number): Promise<File> => {
  const path = photo.webPath
  if (!path) {
    throw new Error('photo has no webPath')
  }
  // WebView 里不能直接 fetch file://，要过一遍 Capacitor 的本地服务地址
  const response = await fetch(Capacitor.convertFileSrc(path))
  if (!response.ok) {
    throw new Error(`read photo failed: ${response.status}`)
  }
  const blob = await response.blob()
  return new File([blob], photoFileName(index, photo.format ?? ''), {
    type: blob.type || 'image/jpeg',
  })
}

/**
 * 从系统相册取图（仅原生壳内可用）。limit 是「还能再加几张」。
 *
 * 取消返回空数组；其余失败原样抛出——翻译成人话是界面层的事，这里不碰词表。
 * 用 Photo Picker（pickImages）而不是先申请 READ_MEDIA_IMAGES：系统选择器只把用户
 * 明确挑中的那几张交给应用，不需要拿整库访问权。
 */
export const pickFromGallery = async (limit: number): Promise<File[]> => {
  const count = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1
  let photos: GalleryPhoto[]
  try {
    const result = await Camera.pickImages({ limit: count, quality: 90 })
    photos = result.photos
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (isCancelled(message)) {
      return []
    }
    throw error
  }
  const files: File[] = []
  for (const [index, photo] of photos.entries()) {
    files.push(await readPhoto(photo, index + 1))
  }
  return files
}
