import '@fontsource-variable/manrope'
import './style.css'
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
