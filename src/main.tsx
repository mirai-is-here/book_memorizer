import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@mantine/core/styles.css'
import './styles.css'
import { MantineProvider, createTheme } from '@mantine/core'

const root = document.getElementById('root')

if (!root) {
  throw new Error('Missing application root')
}

const theme = createTheme({
  primaryColor: 'green',
  defaultRadius: 'md',
  fontFamily: '"Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", system-ui, sans-serif',
  focusRing: 'auto',
})

createRoot(root).render(<MantineProvider theme={theme}><App /></MantineProvider>)
