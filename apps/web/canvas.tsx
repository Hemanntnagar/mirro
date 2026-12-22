import { createPortal } from "react-dom";
import { useLayoutEffect } from "react";
import { Stage, Layer, Rect, Ellipse } from "react-konva";
import { create } from "zustand";
type Shape = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
};
type View = {
  shapes: Shape[];
  camera: { x: number; y: number; z: number };
  width: number;
  height: number;
};
const useView = create<{ view?: View }>(() => ({}));
export default function Canvas() {
  const view = useView((state) => state.view);
  const host = document.getElementById("objects")!;
  useLayoutEffect(() => {
    const update = (e: Event) =>
      useView.setState({ view: (e as CustomEvent<View>).detail });
    window.addEventListener("mirro:render", update);
    window.dispatchEvent(new Event("mirro:ready"));
    return () => window.removeEventListener("mirro:render", update);
  }, []);
  useLayoutEffect(() => {
    if (!view) return;
    host.classList.add("konva-enabled");
    return () => {
      host.classList.remove("konva-enabled");
    };
  }, [view, host]);
  if (!view) return null;
  const {
    camera: { x, y, z },
    width,
    height,
    shapes,
  } = view;
  return createPortal(
    <div
      aria-hidden
      style={{
        position: "absolute",
        zIndex: 2,
        pointerEvents: "none",
        transformOrigin: "0 0",
        transform: "scale(" + 1 / z + ") translate(" + -x + "px," + -y + "px)",
      }}
    >
      <Stage
        width={width}
        height={height}
        x={x}
        y={y}
        scaleX={z}
        scaleY={z}
        listening={false}
      >
        <Layer listening={false}>
          {shapes.map((o) => {
            const w = Math.max(18, o.w || 180),
              h = Math.max(18, o.h || 100);
            const common = {
              fill: o.color || (o.type === "sticky" ? "#ffe38f" : "#eef4ff"),
              shadowColor: "#30344c",
              shadowOpacity: 0.12,
              shadowOffsetY: 5,
              shadowBlur: 10,
              strokeWidth: 1.5,
            };
            return o.type === "ellipse" ? (
              <Ellipse
                key={o.id}
                {...common}
                x={(o.x || 0) + w / 2}
                y={(o.y || 0) + h / 2}
                radiusX={w / 2}
                radiusY={h / 2}
                stroke="#7c8bbc"
              />
            ) : (
              <Rect
                key={o.id}
                {...common}
                x={o.x || 0}
                y={o.y || 0}
                width={w}
                height={h}
                cornerRadius={o.type === "sticky" ? 4 : 10}
                stroke={o.type === "rect" ? "#9cabd6" : undefined}
              />
            );
          })}
        </Layer>
      </Stage>
    </div>,
    document.getElementById("paint")!,
  );
}
