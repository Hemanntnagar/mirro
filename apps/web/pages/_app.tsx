import type { AppProps } from "next/app";
import "../theme.css";
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
