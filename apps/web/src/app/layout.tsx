import './shell.css'
import './guest.css'
export const metadata = { title: 'Hulog' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
