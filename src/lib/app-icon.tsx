import { ImageResponse } from "next/og";

/**
 * The home-screen icon: a white receipt with a stamp on navy.
 * Drawn without text so it needs no font. The receipt sits inside the
 * central 60% so Android's round "maskable" crop never cuts it.
 */
export function appIcon(size: number) {
  const u = size / 100;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1c2b4a" }}>
        <div
          style={{
            width: 44 * u,
            height: 56 * u,
            background: "#ffffff",
            borderRadius: 3 * u,
            display: "flex",
            flexDirection: "column",
            padding: 7 * u,
            gap: 5 * u,
            position: "relative",
          }}
        >
          {[100, 70, 85, 55].map((w, i) => (
            <div key={i} style={{ width: `${w}%`, height: 3.5 * u, background: "#c3cad6", borderRadius: 2 * u }} />
          ))}
          <div
            style={{
              position: "absolute",
              right: -6 * u,
              bottom: -6 * u,
              width: 24 * u,
              height: 24 * u,
              borderRadius: 12 * u,
              border: `${3.5 * u}px solid #6d5fe0`,
              background: "rgba(255,255,255,0.9)",
            }}
          />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
