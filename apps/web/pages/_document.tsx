import { Html, Head, Main, NextScript } from "next/document";
import { readFileSync } from "node:fs";
const html = readFileSync("../../public/index.html", "utf8");
const boot = html.split("<script>")[1].split("</script>")[0];
export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
        <link rel="stylesheet" href="/styles.css" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
