import { replica } from "../replica";
import { subscribe } from "../live";
import { openOutbox } from "../offline";
declare global {
  interface Window {
    mirroControls: typeof controls;
    mirroOutbox: typeof openOutbox;
    mirroLive: typeof subscribe;
    mirroReplica: ReturnType<typeof replica>;
  }
}
import Head from "next/head";
import dynamic from "next/dynamic";
import { Editor } from "../editor";
import { controls } from "../controls";

import { useEffect } from "react";
const Canvas = dynamic(() => import("../canvas"), { ssr: false });
export default function Board() {
  useEffect(() => {
    if (window.mirroControls) return;
    window.mirroControls = controls;
    window.mirroOutbox = openOutbox;
    window.mirroLive = subscribe;
    window.mirroReplica = replica();
    void import("../../../public/app.js");
  }, []);
  return (
    <>
      <Head>
        <title>Mirro — Collaborative canvas</title>
      </Head>
      <Editor />
      <Canvas />
    </>
  );
}
