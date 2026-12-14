import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/geist'
import './style.css'
import './_components/markets.css'
import './_components/mentor.css'
import './_screens/screens.css'
import './_dialogs/sheets.css'
export const metadata = {
  title: 'RehearSOL · Practice on Solana',
  description:
    'Follow live Solana markets, practice with virtual USDC, and compare with a watch-only wallet.',
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
