/**
 * 相册取回的照片转成 File 时用的文件名。
 *
 * 单独一层的理由：取图必须上桥（@capacitor/camera），而文件名是纯计算。
 * 拆出来之后这条规则能被 node 直跑的类型剥离测试覆盖，不必为它引入打包器。
 */

/**
 * 插件报的格式 → 扩展名。
 * 只有 jpeg 需要改名：服务端按扩展名白名单收图，jpeg 与 jpg 是同一件事，统一成后者。
 * 其余格式原样小写；认不出/缺失的按 jpg 处理，让后面的内容校验去拦，不在文件名上编格式。
 */
export const imageExt = (format: string): string => {
  const value = format.trim().toLowerCase()
  if (!value) {
    return 'jpg'
  }
  return value === 'jpeg' ? 'jpg' : value
}

/** photo-1.jpg / photo-2.png：序号从 1 起，与用户眼里「第几张」一致；坏序号退到 1 而不是生成 photo-0 */
export const photoFileName = (index: number, format: string): string => {
  const position = Number.isFinite(index) && index >= 1 ? Math.floor(index) : 1
  return `photo-${position}.${imageExt(format)}`
}
