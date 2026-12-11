import type { AppProps } from "next/app";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/500.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "../styles/globals.css";
import "../styles/chat.css";
import "../styles/station.css";
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
