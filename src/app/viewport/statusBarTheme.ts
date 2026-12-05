/** Keep the native status bar level with the page header in both themes. */
export const statusBarTheme = (dark: boolean) => ({
  color: dark ? '#151517' : '#FFFFFF',
  style: dark ? 'DARK' : 'LIGHT',
})
