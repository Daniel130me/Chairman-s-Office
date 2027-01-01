import '../frontend/src/theme/tokens.css';
import '../frontend/src/style.css';
export const metadata = {
  title: "Chairman's Office", description: 'Your private executive office',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: "Chairman's Office" },
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' }
};
// interactiveWidget 'resizes-content': when the on-screen keyboard opens, the page
// shrinks to the space above it (as a phone app does), so the field being typed in
// and the navigation bar stay visible instead of sliding under the keyboard.
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0e1326', interactiveWidget: 'resizes-content' };
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
