import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/geist'
import './style.css'
import './_components/markets.css'
import './_components/mentor.css'
import './_screens/screens.css'
import './_dialogs/sheets.css'
import './_screens/welcome.css'
import './responsive.css'

const title = 'Rehearsol · What if you traded differently?'
const description =
  'Practice trading with live Solana prices, mirror your wallet, and compare your decisions with holding. No real money moves.'
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.SITE_URL || (host ? 'https://' + host : 'http://localhost:3000'),
  ),
  applicationName: 'Rehearsol',
  alternates: { canonical: '/' },
  title,
  description,
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Rehearsol',
    title,
    description,
  },
  twitter: { card: 'summary_large_image', title, description },
}

export const viewport: Viewport = { themeColor: '#ebe5ff', viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
